import {
  fromOklch,
  parseCssColor,
  readableOn,
  toHex,
  toOklchParts,
  type Srgb,
} from '@/engines/css-color';
import { code } from '@/lib/strings';
import type { Harmony, Options } from './options';

/** Hue turns, in degrees from the base, for each harmony on the OKLCH wheel. */
export const HUE_TURNS: Record<Exclude<Harmony, 'monochromatic'>, readonly number[]> = {
  complementary: [0, 180],
  analogous: [0, -30, 30],
  triadic: [0, 120, 240],
  split: [0, 150, 210],
  tetradic: [0, 60, 180, 240],
  square: [0, 90, 180, 270],
};

/** OKLCH lightness of the monochromatic palette, darkest first. */
const MONO_LIGHTNESS = [0.32, 0.46, 0.6, 0.74, 0.88] as const;

/** Scale steps and their OKLCH lightness, lightest first, in the familiar 50 to 950 naming. */
export const SCALE: readonly (readonly [number, number])[] = [
  [50, 0.975],
  [100, 0.94],
  [200, 0.88],
  [300, 0.8],
  [400, 0.71],
  [500, 0.62],
  [600, 0.53],
  [700, 0.45],
  [800, 0.37],
  [900, 0.29],
  [950, 0.22],
];

/** Below this OKLCH chroma a color reads as grey and has no hue worth turning. */
const GREY_CHROMA = 0.01;

export type Swatch = { hex: string; text: '#000000' | '#ffffff' };
export type ScaleSwatch = Swatch & { step: number; exact: boolean };
export type PaletteColor = Swatch & { name: string; scale: ScaleSwatch[] };
export type Palette = { colors: PaletteColor[]; grey: boolean };

function swatch(color: Srgb): Swatch {
  return { hex: toHex(color), text: readableOn(color) };
}

/** Turns free text into a CSS identifier: lowercase ASCII letters, digits and hyphens. */
export function slugName(input: string): string {
  const slug = input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/, '');
  if (!slug) return 'color';
  return /^[0-9]/.test(slug) ? `color-${slug}` : slug;
}

/**
 * Eleven steps from light to dark that keep the color's hue and chroma (as far
 * as sRGB allows). The step whose lightness is nearest the color's own is the
 * color itself, exactly.
 */
export function buildScale(color: Srgb): ScaleSwatch[] {
  const { l, c, h } = toOklchParts(color);
  let nearest = 0;
  SCALE.forEach(([, lightness], index) => {
    if (Math.abs(lightness - l) < Math.abs(SCALE[nearest]![1] - l)) nearest = index;
  });
  return SCALE.map(([step, lightness], index) => ({
    step,
    exact: index === nearest,
    ...swatch(index === nearest ? color : fromOklch(lightness, c, h)),
  }));
}

/** The palette's colors, base first (darkest first for monochromatic). */
export function harmonyColors(base: Srgb, harmony: Harmony): Srgb[] {
  const { l, c, h } = toOklchParts(base);
  if (harmony === 'monochromatic') {
    let nearest = 0;
    MONO_LIGHTNESS.forEach((lightness, index) => {
      if (Math.abs(lightness - l) < Math.abs(MONO_LIGHTNESS[nearest]! - l)) nearest = index;
    });
    return MONO_LIGHTNESS.map((lightness, index) =>
      index === nearest ? base : fromOklch(lightness, c, h),
    );
  }
  return HUE_TURNS[harmony].map((turn) => (turn === 0 ? base : fromOklch(l, c, h + turn)));
}

export function buildPalette(options: Options): Palette {
  const base = parseCssColor(options.base);
  const opaque = { r: base.r, g: base.g, b: base.b };
  const prefix = slugName(options.name);
  const colors = harmonyColors(opaque, options.harmony).map((color, index) => ({
    name: `${prefix}-${index + 1}`,
    ...swatch(color),
    scale: options.scales ? buildScale(color) : [],
  }));
  const grey = options.harmony !== 'monochromatic' && toOklchParts(opaque).c < GREY_CHROMA;
  return { colors, grey };
}

export function toCss(palette: Palette): string {
  const lines = palette.colors.flatMap((color) => [
    code`  --${color.name}: ${color.hex};`,
    ...color.scale.map((step) => code`  --${color.name}-${step.step}: ${step.hex};`),
  ]);
  return code`:root {\n${lines.join('\n')}\n}\n`;
}

export function toTailwind(palette: Palette): string {
  const lines = palette.colors.flatMap((color) => [
    code`  --color-${color.name}: ${color.hex};`,
    ...color.scale.map((step) => code`  --color-${color.name}-${step.step}: ${step.hex};`),
  ]);
  return code`@theme {\n${lines.join('\n')}\n}\n`;
}

/**
 * Nested by color when there are scales, with the base under DEFAULT, which is
 * also the shape a Tailwind v3 `colors` setting takes.
 */
export function toJson(palette: Palette): string {
  const entries = palette.colors.map((color) => {
    if (!color.scale.length) return [color.name, color.hex] as const;
    const scale: Record<string, string> = { DEFAULT: color.hex };
    for (const step of color.scale) scale[String(step.step)] = step.hex;
    return [color.name, scale] as const;
  });
  return `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`;
}
