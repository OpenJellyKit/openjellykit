import { converter, formatHex, formatHsl, formatRgb, toGamut, type Color } from 'culori/fn';
// The CSS Color 4 spaces only: the main entry also registers a dozen that CSS cannot express.
import { oklch as toOklch, rgb as toRgb } from 'culori/css';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type MixSpace = Options['space'];

type Channels = [number, number, number];

type SpaceInfo = {
  /** culori's name for the space. */
  mode: 'rgb' | 'lrgb' | 'oklab' | 'lab' | 'oklch' | 'lch';
  /** The name color-mix() uses. */
  css: string;
  keys: readonly [string, string, string];
  polar: boolean;
};

const SPACES: Record<MixSpace, SpaceInfo> = {
  srgb: { mode: 'rgb', css: 'srgb', keys: ['r', 'g', 'b'], polar: false },
  linear: { mode: 'lrgb', css: 'srgb-linear', keys: ['r', 'g', 'b'], polar: false },
  oklab: { mode: 'oklab', css: 'oklab', keys: ['l', 'a', 'b'], polar: false },
  lab: { mode: 'lab', css: 'lab', keys: ['l', 'a', 'b'], polar: false },
  oklch: { mode: 'oklch', css: 'oklch', keys: ['l', 'c', 'h'], polar: true },
  lch: { mode: 'lch', css: 'lch', keys: ['l', 'c', 'h'], polar: true },
};

const intoSrgb = toGamut('rgb', 'oklch');

/** A hue counts as missing (as CSS treats a gray's) below this chroma. */
const ACHROMATIC = 1e-4;

/** Half of one 8-bit step: the rounding in HEX output is not counted as leaving sRGB. */
const GAMUT_SLACK = 0.5 / 255;

type Coords = { channels: Channels; hasHue: boolean };

function coordsOf(hex: string, space: MixSpace): Coords {
  const info = SPACES[space];
  const color = converter(info.mode)(hex) as unknown as Record<string, number | undefined>;
  const channels = info.keys.map((key) => color[key] ?? 0) as Channels;
  const hasHue = info.polar && color.h !== undefined && channels[1] > ACHROMATIC;
  return { channels, hasHue };
}

/**
 * The weighted mean of colors in one space. In the polar spaces the hue is
 * averaged along the shorter way round the circle, as CSS does, and a gray's
 * missing hue takes no part, so mixing with gray keeps the other color's hue.
 */
export function mixCoords(colors: readonly string[], weights: readonly number[], space: MixSpace) {
  const total = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  if (!(total > 0)) throw new ToolError(s.noWeight);
  const info = SPACES[space];
  const coords = colors.map((hex) => coordsOf(hex, space));
  const result: Channels = [0, 0, 0];
  coords.forEach((coord, i) => {
    const share = Math.max(0, weights[i] ?? 0) / total;
    for (let k = 0; k < 3; k += 1) result[k] = (result[k] ?? 0) + share * (coord.channels[k] ?? 0);
  });
  if (info.polar) {
    let reference: number | undefined;
    let hue = 0;
    let hueWeight = 0;
    coords.forEach((coord, i) => {
      const weight = Math.max(0, weights[i] ?? 0);
      if (!coord.hasHue || weight === 0) return;
      const h = coord.channels[2];
      reference ??= h;
      // Unwrap each hue to within half a turn of the first one, so the mean goes the short way.
      const delta = ((((h - reference) % 360) + 540) % 360) - 180;
      hue += weight * (reference + delta);
      hueWeight += weight;
    });
    result[2] = hueWeight > 0 ? (((hue / hueWeight) % 360) + 360) % 360 : 0;
  }
  return result;
}

function toColor(channels: Channels, space: MixSpace): Color {
  const info = SPACES[space];
  const color: Record<string, number | string> = { mode: info.mode };
  info.keys.forEach((key, i) => {
    color[key] = channels[i] ?? 0;
  });
  return color as unknown as Color;
}

export type Displayable = { hex: string; rgb: string; hsl: string; oklch: string; mapped: boolean };

function round(value: number, digits: number): string {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** A mixed color brought into sRGB (by lowering OKLCH chroma) and written several ways. */
export function displayable(channels: Channels, space: MixSpace): Displayable {
  const exact = toRgb(toColor(channels, space));
  const mapped = [exact.r, exact.g, exact.b].some(
    (value) => value < -GAMUT_SLACK || value > 1 + GAMUT_SLACK,
  );
  const inside = mapped ? toRgb(intoSrgb(exact)) : exact;
  const clipped = {
    mode: 'rgb' as const,
    r: Math.min(1, Math.max(0, inside.r)),
    g: Math.min(1, Math.max(0, inside.g)),
    b: Math.min(1, Math.max(0, inside.b)),
  };
  const lch = toOklch(clipped);
  const hue = lch.h === undefined || lch.c < ACHROMATIC ? 0 : lch.h;
  return {
    hex: formatHex(clipped),
    rgb: formatRgb(clipped),
    hsl: formatHsl(clipped),
    oklch: code`oklch(${round(lch.l * 100, 2)}% ${round(lch.c, 4)} ${round(hue, 2)})`,
    mapped,
  };
}

export function activeColors(options: Options): { colors: string[]; weights: number[] } {
  const count = Number(options.count);
  const colors = [options.color1, options.color2, options.color3, options.color4].slice(0, count);
  const weights = [options.weight1, options.weight2, options.weight3, options.weight4]
    .slice(0, count)
    .map((weight) => (Number.isFinite(weight) ? Math.max(0, weight) : 0));
  return { colors, weights };
}

/** The mix of the chosen colors in the chosen amounts. */
export function mixColors(options: Options): Displayable {
  const { colors, weights } = activeColors(options);
  return displayable(mixCoords(colors, weights, options.space), options.space);
}

/**
 * Evenly spaced colors from the first color to the last, passing through the
 * others in order, each pair blended in the chosen space.
 */
export function mixScale(options: Options): Displayable[] {
  const { colors } = activeColors(options);
  const steps = Math.round(
    Math.min(21, Math.max(2, Number.isFinite(options.steps) ? options.steps : 7)),
  );
  const segments = colors.length - 1;
  return Array.from({ length: steps }, (_, i) => {
    const position = (i / (steps - 1)) * segments;
    const index = Math.min(segments - 1, Math.floor(position));
    const t = position - index;
    const pair = [colors[index] ?? '#000000', colors[index + 1] ?? '#000000'];
    return displayable(mixCoords(pair, [1 - t, t], options.space), options.space);
  });
}

function percent(value: number): string {
  return `${round(value, 2)}%`;
}

/**
 * The same mix as CSS. color-mix() takes two colors, so more are nested, which
 * gives the same result in the rectangular spaces. Polar spaces nest differently
 * (the hue is blended pair by pair), so they get CSS only for two colors.
 */
export function colorMixCss(options: Options): string | null {
  const { colors, weights } = activeColors(options);
  const info = SPACES[options.space];
  if (info.polar && colors.length > 2) return null;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!(total > 0)) return null;
  let expression = colors[0] ?? '';
  let sofar = weights[0] ?? 0;
  for (let i = 1; i < colors.length; i += 1) {
    const weight = weights[i] ?? 0;
    const together = sofar + weight;
    if (together === 0) continue;
    // color-mix() normalises percentages that add up to 100, so write them that way.
    const first = percent((sofar / together) * 100);
    const second = percent((weight / together) * 100);
    expression = code`color-mix(in ${info.css}, ${expression} ${first}, ${colors[i] ?? ''} ${second})`;
    sofar = together;
  }
  return expression;
}

export function mixReadout(options: Options): Readout {
  const mixed = mixColors(options);
  const { weights } = activeColors(options);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const shares = weights.map((weight) => percent((weight / total) * 100)).join(' : ');
  const scale = mixScale(options);
  const css = colorMixCss(options);
  return {
    summary: { tone: 'ok', text: s.mixedSummary(mixed.hex) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.hex, value: mixed.hex, hint: s.shares(shares) },
          { label: s.oklchValue, value: mixed.oklch },
        ],
      },
      {
        kind: 'rows',
        rows: [
          { label: s.hex, value: mixed.hex, mono: true, copy: true },
          { label: s.rgb, value: mixed.rgb, mono: true, copy: true },
          { label: s.hsl, value: mixed.hsl, mono: true, copy: true },
          { label: s.oklchValue, value: mixed.oklch, mono: true, copy: true },
        ],
      },
      ...(mixed.mapped ? [{ kind: 'note' as const, tone: 'info' as const, text: s.mapped }] : []),
      ...(css ? [{ kind: 'code' as const, title: s.cssTitle, text: css, wrap: true }] : []),
      {
        kind: 'table',
        title: s.scale,
        columns: [s.step, s.hex, s.position],
        rows: scale.map((color, i) => [
          String(i + 1),
          color.hex,
          percent((i / (scale.length - 1)) * 100),
        ]),
        numeric: [0, 2],
      },
    ],
  };
}
