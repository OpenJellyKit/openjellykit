import {
  parseHexColor,
  SOLID_SOFTNESS_SPAN,
  SOLID_TOLERANCE_SPAN,
  type Rgb,
} from '@/engines/image-keying';
import type { Pixels } from '@/engines/pixel-effects';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type ReplaceMode = Options['mode'];

export type ReplaceSettings = {
  from: Rgb;
  to: Rgb;
  mode: ReplaceMode;
  /** 0 to 100. */
  tolerance: number;
  /** 0 to 100. */
  softness: number;
};

/** In Hue only, tolerance 100 % reaches this many degrees of hue, and softness adds half again. */
export const HUE_TOLERANCE_SPAN = 90;
export const HUE_SOFTNESS_SPAN = 45;

/** Below this chroma (max minus min channel, out of 255) a pixel is a grey and has no hue. */
export const GREY_CHROMA = 12;

/** The output file is named with this after the original name. */
export const SUFFIX = 'recolored';

/** Keep the source format where the browser writes it: a colour swap is not a format change. */
export const KEEP_FORMAT = true;

const RGB_SPAN = Math.sqrt(3) * 255;
const INV_255 = 1 / 255;
const ONE_SIXTH = 1 / 6;
const ONE_THIRD = 1 / 3;
const TWO_THIRDS = 2 / 3;

function percent(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) / 100 : 0;
}

/** HSL hue in degrees (0 to 360) and chroma (0 to 255) of 8-bit channels. */
export function hueAndChroma(r: number, g: number, b: number): { hue: number; chroma: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  if (chroma === 0) return { hue: 0, chroma };
  let hue: number;
  if (max === r) hue = ((g - b) / chroma) % 6;
  else if (max === g) hue = (b - r) / chroma + 2;
  else hue = (r - g) / chroma + 4;
  hue *= 60;
  return { hue: hue < 0 ? hue + 360 : hue, chroma };
}

/** The shorter way round the colour wheel between two hues, in degrees: 0 to 180. */
export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function checkSettings(settings: ReplaceSettings): void {
  const { from, to } = settings;
  if (settings.mode !== 'hue') return;
  if (hueAndChroma(from.r, from.g, from.b).chroma < GREY_CHROMA) {
    throw new ToolError(s.greyHue, { detail: s.greyHueHelp });
  }
  // A grey's hue reads as 0°, so turning to it would make every match red.
  if (hueAndChroma(to.r, to.g, to.b).chroma < GREY_CHROMA) {
    throw new ToolError(s.greyTarget, { detail: s.greyHueHelp });
  }
}

/**
 * Reads the options, on the main thread before any work, so that its messages keep their detail:
 * a colour that is not `#rrggbb` (or `#rgb`), or a grey in Hue only, is a `ToolError`.
 */
export function settingsOf(options: Options): ReplaceSettings {
  const settings: ReplaceSettings = {
    from: parseHexColor(options.from),
    to: parseHexColor(options.to),
    mode: options.mode,
    tolerance: options.tolerance,
    softness: options.softness,
  };
  checkSettings(settings);
  return settings;
}

/** A pass that matched nothing would hand back the same picture: say so instead. */
export function assertMatched(matched: number, from: string): void {
  if (matched === 0) {
    throw new ToolError(s.nothingMatched(from.trim().toLowerCase()), {
      detail: s.nothingMatchedHelp,
    });
  }
}

/**
 * Replaces one colour with another, in place. A pixel's weight is 1 within the tolerance, falls
 * to 0 across the soft edge, and mixes the original with its replacement:
 * - `shade` adds the step from `from` to `to` to every channel, so a darker or lighter variant of
 *   the colour becomes the same variant of the new one;
 * - `hue` matches by hue alone and turns it by the angle between the two colours, keeping each
 *   pixel's saturation and lightness;
 * - `solid` paints `to` flat.
 * Alpha is never changed, and fully transparent pixels are left alone. Returns how many pixels
 * matched (fully or across the soft edge) and how many of those actually changed.
 */
export function replaceColor(
  pixels: Pixels,
  settings: ReplaceSettings,
): { matched: number; changed: number } {
  const { data } = pixels;
  const { from, to, mode } = settings;
  const tolerance = percent(settings.tolerance);
  const softness = percent(settings.softness);

  checkSettings(settings);

  let matched = 0;
  let changed = 0;
  const len = data.length;

  if (mode === 'hue') {
    const fromH = hueAndChroma(from.r, from.g, from.b).hue;
    const toH = hueAndChroma(to.r, to.g, to.b).hue;
    const shift = ((((toH - fromH) / 360) % 1) + 1) % 1;
    const inner = tolerance * HUE_TOLERANCE_SPAN;
    const band = softness * HUE_SOFTNESS_SPAN;
    const outer = inner + band;
    const invBand = band > 0 ? 1 / band : 0;

    for (let i = 0; i < len; i += 4) {
      if (data[i + 3] === 0) continue;
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      const max = r > g ? (r > b ? r : b) : g > b ? g : b;
      const min = r < g ? (r < b ? r : b) : g < b ? g : b;
      const chroma = max - min;
      if (chroma < GREY_CHROMA) continue;

      const h6 =
        max === r
          ? (g - b) / chroma + (g < b ? 6 : 0)
          : max === g
            ? (b - r) / chroma + 2
            : (r - g) / chroma + 4;
      const hue = h6 * 60;
      let diff = hue - fromH;
      if (diff < 0) diff = -diff;
      if (diff > 180) diff = 360 - diff;

      let weight: number;
      if (diff <= inner) {
        weight = 1;
      } else if (band <= 0 || diff >= outer) {
        continue;
      } else {
        weight = 1 - (diff - inner) * invBand;
        if (weight <= 0) continue;
      }
      matched++;

      if (shift === 0) continue;

      const maxN = max * INV_255;
      const minN = min * INV_255;
      const l = (maxN + minN) * 0.5;
      const d = chroma * INV_255;
      const sat = l > 0.5 ? d / (2 - maxN - minN) : d / (maxN + minN);
      let h = h6 * ONE_SIXTH + shift;
      if (h >= 1) h -= 1;
      const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
      const p = 2 * l - q;
      const qp6 = (q - p) * 6;

      let hr = h + ONE_THIRD;
      if (hr > 1) hr -= 1;
      const nr =
        (hr < ONE_SIXTH
          ? p + qp6 * hr
          : hr < 0.5
            ? q
            : hr < TWO_THIRDS
              ? p + qp6 * (TWO_THIRDS - hr)
              : p) * 255;
      const ng =
        (h < ONE_SIXTH
          ? p + qp6 * h
          : h < 0.5
            ? q
            : h < TWO_THIRDS
              ? p + qp6 * (TWO_THIRDS - h)
              : p) * 255;
      let hb = h - ONE_THIRD;
      if (hb < 0) hb += 1;
      const nb =
        (hb < ONE_SIXTH
          ? p + qp6 * hb
          : hb < 0.5
            ? q
            : hb < TWO_THIRDS
              ? p + qp6 * (TWO_THIRDS - hb)
              : p) * 255;

      data[i] = Math.round(r + (nr - r) * weight);
      data[i + 1] = Math.round(g + (ng - g) * weight);
      data[i + 2] = Math.round(b + (nb - b) * weight);
      if (data[i] !== r || data[i + 1] !== g || data[i + 2] !== b) changed++;
    }
    return { matched, changed };
  }

  const fromR = from.r;
  const fromG = from.g;
  const fromB = from.b;
  const toR = to.r;
  const toG = to.g;
  const toB = to.b;
  const dr = toR - fromR;
  const dg = toG - fromG;
  const db = toB - fromB;
  const innerRgb = tolerance * SOLID_TOLERANCE_SPAN * RGB_SPAN;
  const bandRgb = softness * SOLID_SOFTNESS_SPAN * RGB_SPAN;
  const outerRgb = innerRgb + bandRgb;
  const innerSq = innerRgb * innerRgb;
  const outerSq = outerRgb * outerRgb;
  const invBandRgb = bandRgb > 0 ? 1 / bandRgb : 0;
  const isShade = mode === 'shade';

  for (let i = 0; i < len; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const rr = r - fromR;
    const gg = g - fromG;
    const bb = b - fromB;
    const distSq = rr * rr + gg * gg + bb * bb;

    let weight: number;
    if (distSq <= innerSq) {
      weight = 1;
    } else if (bandRgb <= 0 || distSq >= outerSq) {
      continue;
    } else {
      weight = 1 - (Math.sqrt(distSq) - innerRgb) * invBandRgb;
      if (weight <= 0) continue;
    }
    matched++;

    const nr = isShade ? r + dr : toR;
    const ng = isShade ? g + dg : toG;
    const nb = isShade ? b + db : toB;
    // Uint8ClampedArray clamps a shifted channel into 0 to 255.
    data[i] = weight === 1 ? Math.round(nr) : Math.round(r + (nr - r) * weight);
    data[i + 1] = weight === 1 ? Math.round(ng) : Math.round(g + (ng - g) * weight);
    data[i + 2] = weight === 1 ? Math.round(nb) : Math.round(b + (nb - b) * weight);
    if (data[i] !== r || data[i + 1] !== g || data[i + 2] !== b) changed++;
  }
  return { matched, changed };
}
