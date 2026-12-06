import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** A whole number from 0 up to (not including) `maxExclusive`. */
export type RandomInt = (maxExclusive: number) => number;

/** Uniform, from the browser's cryptographic generator, with rejection sampling to avoid bias. */
export const secureRandomInt: RandomInt = (maxExclusive) => {
  if (maxExclusive <= 1) return 0;
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0]!;
    if (value < limit) return value % maxExclusive;
  }
};

export type HslColor = { h: number; s: number; l: number };
export type RandomColor = HslColor & { r: number; g: number; b: number };

const int = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)));

/** Picks a whole-number HSL color inside the options' ranges. */
export function pickHsl(options: Options, random: RandomInt = secureRandomInt): HslColor {
  const from = int(options.hueFrom, 0, 360);
  const to = int(options.hueTo, 0, 360);
  const satMin = int(options.satMin, 0, 100);
  const satMax = int(options.satMax, 0, 100);
  const lightMin = int(options.lightMin, 0, 100);
  const lightMax = int(options.lightMax, 0, 100);
  if (satMin > satMax) throw new ToolError(s.satOrder);
  if (lightMin > lightMax) throw new ToolError(s.lightOrder);

  // The span of hues allowed, wrapping past 360. A full circle is 360 distinct
  // hues, not 361: 0° and 360° are the same red and must not be counted twice.
  const span = from <= to ? to - from : 360 - from + to;
  const h = span >= 360 ? random(360) : (from + random(span + 1)) % 360;
  return {
    h,
    s: satMin + random(satMax - satMin + 1),
    l: lightMin + random(lightMax - lightMin + 1),
  };
}

/** HSL (degrees, percent) to 8-bit sRGB, by the CSS Color 4 formula. */
export function hslToRgb({ h, s: sat, l }: HslColor): { r: number; g: number; b: number } {
  const saturation = sat / 100;
  const lightness = l / 100;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const a = saturation * Math.min(lightness, 1 - lightness);
    return lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return {
    r: Math.round(f(0) * 255),
    g: Math.round(f(8) * 255),
    b: Math.round(f(4) * 255),
  };
}

const hex2 = (value: number) => value.toString(16).padStart(2, '0');

export function formatColor(color: RandomColor): { hex: string; rgb: string; hsl: string } {
  return {
    hex: `#${hex2(color.r)}${hex2(color.g)}${hex2(color.b)}`,
    rgb: code`rgb(${color.r} ${color.g} ${color.b})`,
    hsl: code`hsl(${color.h} ${color.s}% ${color.l}%)`,
  };
}

export function randomColor(options: Options, random: RandomInt = secureRandomInt): RandomColor {
  const hsl = pickHsl(options, random);
  return { ...hsl, ...hslToRgb(hsl) };
}

/** One generated color as text, in the chosen notation or all three. */
export function generateColor(options: Options, random: RandomInt = secureRandomInt): string {
  const text = formatColor(randomColor(options, random));
  if (options.format === 'all') return `${text.hex}  ${text.rgb}  ${text.hsl}`;
  return text[options.format];
}

/**
 * Reads a generated value back, for the swatch and the notations under it. HSL
 * is preferred when present because it is the value that was drawn.
 */
export function readGenerated(value: string): { hex: string; rgb: string; hsl: string } | null {
  const hsl = /hsl\((\d+) (\d+)% (\d+)%\)/.exec(value);
  if (hsl) {
    const color = { h: Number(hsl[1]), s: Number(hsl[2]), l: Number(hsl[3]) };
    return formatColor({ ...color, ...hslToRgb(color) });
  }
  const rgb = /rgb\((\d+) (\d+) (\d+)\)/.exec(value);
  const hex = /#([0-9a-f]{6})/.exec(value);
  const channels = rgb
    ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
    : hex
      ? [0, 2, 4].map((at) => parseInt(hex[1]!.slice(at, at + 2), 16))
      : null;
  if (!channels) return null;
  const [r, g, b] = channels as [number, number, number];
  return formatColor({ ...rgbToHsl(r, g, b), r, g, b });
}

/** 8-bit sRGB to whole-number HSL, for display only. */
export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l: Math.round(l * 100) };
  const sat = d / (1 - Math.abs(2 * l - 1));
  let h = max === rn ? ((gn - bn) / d) % 6 : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
  h = Math.round(h * 60);
  if (h < 0) h += 360;
  return { h: h % 360, s: Math.round(sat * 100), l: Math.round(l * 100) };
}
