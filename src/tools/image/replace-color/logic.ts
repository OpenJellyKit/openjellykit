import {
  parseHexColor,
  rampAlpha,
  rgbDistance,
  SOLID_SOFTNESS_SPAN,
  SOLID_TOLERANCE_SPAN,
  type Rgb,
} from '@/engines/image-keying';
import { rotateHue, type Pixels } from '@/engines/pixel-effects';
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
  const dr = to.r - from.r;
  const dg = to.g - from.g;
  const db = to.b - from.b;

  checkSettings(settings);
  const fromHue = hueAndChroma(from.r, from.g, from.b);
  const toHue = hueAndChroma(to.r, to.g, to.b);
  const turn = toHue.hue - fromHue.hue;
  const inner = mode === 'hue' ? tolerance * HUE_TOLERANCE_SPAN : tolerance * SOLID_TOLERANCE_SPAN;
  const band = mode === 'hue' ? softness * HUE_SOFTNESS_SPAN : softness * SOLID_SOFTNESS_SPAN;

  let matched = 0;
  let changed = 0;
  const pixel: Rgb = { r: 0, g: 0, b: 0 };
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;

    let distance: number;
    if (mode === 'hue') {
      const own = hueAndChroma(r, g, b);
      if (own.chroma < GREY_CHROMA) continue;
      distance = hueDistance(own.hue, fromHue.hue);
    } else {
      pixel.r = r;
      pixel.g = g;
      pixel.b = b;
      distance = rgbDistance(pixel, from);
    }
    // rampAlpha is 0 inside the tolerance and 1 past the soft edge: the share to keep.
    const weight = 1 - rampAlpha(distance, inner, band);
    if (weight <= 0) continue;
    matched++;

    let nr: number;
    let ng: number;
    let nb: number;
    if (mode === 'shade') {
      nr = r + dr;
      ng = g + dg;
      nb = b + db;
    } else if (mode === 'hue') {
      [nr, ng, nb] = rotateHue(r, g, b, turn);
    } else {
      nr = to.r;
      ng = to.g;
      nb = to.b;
    }
    const outR = Math.round(r + (nr - r) * weight);
    const outG = Math.round(g + (ng - g) * weight);
    const outB = Math.round(b + (nb - b) * weight);
    // Uint8ClampedArray clamps a shifted channel into 0 to 255.
    data[i] = outR;
    data[i + 1] = outG;
    data[i + 2] = outB;
    if (data[i] !== r || data[i + 1] !== g || data[i + 2] !== b) changed++;
  }
  return { matched, changed };
}
