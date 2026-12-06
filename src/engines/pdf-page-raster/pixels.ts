import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** A color as 0 to 255 channels. */
export type Rgb = { r: number; g: number; b: number };

/** Pixels as a canvas hands them over: RGBA, 8 bits a channel, row by row. */
export type Rgba = Uint8ClampedArray | Uint8Array;

/*
 * Luma with the ITU-R BT.601 weights, the ones JPEG and most print drivers use
 * to turn RGB into gray. Fixed point (weights out of 65,536) keeps it exact and
 * fast: 19,595 + 38,470 + 7,471 = 65,536, so white stays 255 and black stays 0.
 */
const WR = 19_595;
const WG = 38_470;
const WB = 7_471;

function luma(r: number, g: number, b: number): number {
  return (WR * r + WG * g + WB * b + 32_768) >> 16;
}

/** Gray value (0 to 255) of one color, as `grayscalePixels` computes it. */
export function lumaOf(color: Rgb): number {
  return luma(color.r, color.g, color.b);
}

/** In place: every pixel becomes its gray. Alpha is left alone. */
export function grayscalePixels(data: Rgba): void {
  for (let i = 0; i + 3 < data.length; i += 4) {
    const y = luma(data[i]!, data[i + 1]!, data[i + 2]!);
    data[i] = y;
    data[i + 1] = y;
    data[i + 2] = y;
  }
}

/** One byte a pixel: the gray of each RGBA pixel, for a DeviceGray image. */
export function grayPlane(data: Rgba): Uint8Array {
  const plane = new Uint8Array(Math.floor(data.length / 4));
  for (let p = 0, i = 0; p < plane.length; p += 1, i += 4) {
    plane[p] = luma(data[i]!, data[i + 1]!, data[i + 2]!);
  }
  return plane;
}

/** In place: each color channel becomes 255 minus itself (a photographic negative). */
export function invertPixels(data: Rgba): void {
  for (let i = 0; i + 3 < data.length; i += 4) {
    data[i] = 255 - data[i]!;
    data[i + 1] = 255 - data[i + 1]!;
    data[i + 2] = 255 - data[i + 2]!;
  }
}

/**
 * In place: maps each pixel's gray onto a two-color scale, so white paper
 * becomes `paper` and black ink becomes `ink`, with every shade in between on
 * the straight line joining them. Colors in the page are reduced to their gray
 * first, so photographs come out in the two chosen tones.
 */
export function recolorPixels(data: Rgba, paper: Rgb, ink: Rgb): void {
  // One lookup table per channel: 256 entries instead of a multiply per pixel.
  const table = (from: number, to: number) => {
    const out = new Uint8Array(256);
    for (let y = 0; y < 256; y += 1) out[y] = Math.round(from + ((to - from) * y) / 255);
    return out;
  };
  const red = table(ink.r, paper.r);
  const green = table(ink.g, paper.g);
  const blue = table(ink.b, paper.b);
  for (let i = 0; i + 3 < data.length; i += 4) {
    const y = luma(data[i]!, data[i + 1]!, data[i + 2]!);
    data[i] = red[y]!;
    data[i + 1] = green[y]!;
    data[i + 2] = blue[y]!;
  }
}

/** `#rrggbb` (any case, the `#` optional) to channels; anything else is a ToolError. */
export function parseHexColor(text: string): Rgb {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text.trim());
  if (!match) throw new ToolError(s.badColor(text));
  return {
    r: Number.parseInt(match[1]!, 16),
    g: Number.parseInt(match[2]!, 16),
    b: Number.parseInt(match[3]!, 16),
  };
}
