import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** RGBA pixels, four bytes per pixel, rows top to bottom: the shape of `ImageData`. */
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };

export type Rgb = readonly [number, number, number];

/** Rec. 709 luma of gamma-encoded values, as most editors compute "brightness". */
export const LUMA_709 = [0.2126, 0.7152, 0.0722] as const;
export const LUMA_601 = [0.299, 0.587, 0.114] as const;

export function luma(r: number, g: number, b: number): number {
  return LUMA_709[0] * r + LUMA_709[1] * g + LUMA_709[2] * b;
}

export function checkPixels(pixels: Pixels): void {
  const { data, width, height } = pixels;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 0 ||
    height < 0 ||
    data.length !== width * height * 4
  ) {
    throw new ToolError(s.badPixels);
  }
}

export function parseHexColor(text: string): Rgb {
  const match = /^#?([0-9a-f]{6})$/i.exec(text.trim());
  if (!match?.[1]) throw new ToolError(s.badColor(text));
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * A small, fast, seedable generator (mulberry32). Grain only needs to look random and stay the
 * same while a slider moves, not to be unpredictable.
 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
