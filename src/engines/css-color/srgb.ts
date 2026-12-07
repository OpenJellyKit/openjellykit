import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** An sRGB color with channels and alpha from 0 to 1. */
export type Srgba = { r: number; g: number; b: number; alpha: number };
export type Srgb = { r: number; g: number; b: number };

const clamp01 = (value: number) => (value > 0 ? (value < 1 ? value : 1) : 0);

/** Longer than any real CSS color, short enough that parsing it is instant. */
const MAX_LENGTH = 200;

/**
 * Parses a hex color (`#rgb`, `#rgba`, `#rrggbb`, or `#rrggbbaa`, with or without `#`) into sRGB.
 * Throws a ToolError for empty, over-long, or non-hex input without pulling in the full CSS parser.
 */
export function parseHexColor(input: string): Srgba {
  const text = input.trim();
  if (!text) throw new ToolError(s.empty);
  if (text.length > MAX_LENGTH) throw new ToolError(s.tooLong);
  const hex = text.startsWith('#') ? text.slice(1) : text;
  if (!/^[0-9a-f]+$/i.test(hex)) {
    throw new ToolError(s.notAColor(text), { detail: s.examples });
  }
  if (hex.length === 3 || hex.length === 4) {
    const r = Number.parseInt(hex[0]!, 16) / 15;
    const g = Number.parseInt(hex[1]!, 16) / 15;
    const b = Number.parseInt(hex[2]!, 16) / 15;
    const alpha = hex.length === 4 ? Number.parseInt(hex[3]!, 16) / 15 : 1;
    return { r, g, b, alpha };
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = Number.parseInt(hex.slice(0, 2), 16) / 255;
    const g = Number.parseInt(hex.slice(2, 4), 16) / 255;
    const b = Number.parseInt(hex.slice(4, 6), 16) / 255;
    const alpha = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, alpha };
  }
  throw new ToolError(s.notAColor(text), { detail: s.examples });
}

/** Lower-case `#rrggbb`, alpha dropped. */
export function toHex(color: Srgb): string {
  const r = Math.round(clamp01(Number.isFinite(color.r) ? color.r : 0) * 255);
  const g = Math.round(clamp01(Number.isFinite(color.g) ? color.g : 0) * 255);
  const b = Math.round(clamp01(Number.isFinite(color.b) ? color.b : 0) * 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Lays a translucent color over an opaque backdrop, as a browser paints it in sRGB. */
export function composite(top: Srgba, backdrop: Srgb): Srgb {
  const a = top.alpha;
  return {
    r: top.r * a + backdrop.r * (1 - a),
    g: top.g * a + backdrop.g * (1 - a),
    b: top.b * a + backdrop.b * (1 - a),
  };
}

const linear = (channel: number) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** WCAG 2 relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(color: Srgb): number {
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

/** WCAG 2 contrast ratio, 1 to 21, in either order. */
export function contrastRatio(a: Srgb, b: Srgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Black or white, whichever reads better on `background`. */
export function readableOn(background: Srgb): '#000000' | '#ffffff' {
  const black = contrastRatio(background, { r: 0, g: 0, b: 0 });
  const white = contrastRatio(background, { r: 1, g: 1, b: 1 });
  return black >= white ? '#000000' : '#ffffff';
}
