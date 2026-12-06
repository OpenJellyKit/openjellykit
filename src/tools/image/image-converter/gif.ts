/**
 * Still GIF output: one frame, at most 256 colours, and one-bit transparency. Pure data in and
 * out, so it runs in the tool's worker. The LZW writer and the palette-exact frame come from
 * `@/engines/gif-encode`; colour reduction is gifenc's quantiser.
 */

import {
  ditherToPalette,
  encodeIndexedGif,
  MAX_GIF_SIDE,
  type Dither,
  type Palette,
} from '@/engines/gif-encode';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/**
 * A pixel at least this opaque (128 of 255, half or more) is solid in the GIF; anything less is
 * clear. GIF has no partial transparency, so every pixel lands on one side.
 */
export const ALPHA_THRESHOLD = 128;
/** At most this many pixels feed the quantiser; more adds time and barely changes the palette. */
const SAMPLE_PIXELS = 1_000_000;

export type StillGifOptions = {
  /** 2 to 256, the see-through entry included when the picture needs one. */
  colors: number;
  dither: Dither;
};

export type StillGifReport = {
  /** Pixels that were neither fully clear nor fully solid (alpha 1 to 254). */
  partialPixels: number;
  /** Pixels that are see-through in the GIF (alpha under the threshold). */
  clearPixels: number;
  /** Distinct colours among the solid pixels of the source. */
  sourceColors: number;
  /** Colours in the GIF's palette, not counting the see-through entry. */
  paletteColors: number;
  /** True when colours had to be merged to fit the palette. */
  reduced: boolean;
};

export type StillGif = { bytes: Uint8Array; report: StillGifReport };

/** Throws before any pixel is read when a picture is past what GIF output takes here. */
export function checkGifSize(width: number, height: number): void {
  if (width > MAX_GIF_SIDE || height > MAX_GIF_SIDE) {
    throw new ToolError(s.gifTooLarge, {
      detail: s.gifTooLargeDetail(width, height, MAX_GIF_SIDE),
    });
  }
}

type Census = { partialPixels: number; clearPixels: number; colors: number };

/** Counts partial and clear pixels and the distinct colours of the solid ones (exactly). */
export function census(rgba: Uint8Array | Uint8ClampedArray): Census {
  const seen = new Uint32Array(1 << 19);
  let partialPixels = 0;
  let clearPixels = 0;
  let colors = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] ?? 0;
    if (alpha > 0 && alpha < 255) partialPixels += 1;
    if (alpha < ALPHA_THRESHOLD) {
      clearPixels += 1;
      continue;
    }
    const key = ((rgba[i] ?? 0) << 16) | ((rgba[i + 1] ?? 0) << 8) | (rgba[i + 2] ?? 0);
    const word = key >>> 5;
    const bit = 1 << (key & 31);
    const current = seen[word] ?? 0;
    if ((current & bit) === 0) {
      seen[word] = current | bit;
      colors += 1;
    }
  }
  return { partialPixels, clearPixels, colors };
}

/** Every solid colour in first-seen order, with an index per pixel (clear pixels get `clear`). */
function exactPalette(
  rgba: Uint8Array | Uint8ClampedArray,
  clear: number,
): { palette: Palette; indices: Uint8Array } {
  const palette: Palette = [];
  const lookup = new Map<number, number>();
  const indices = new Uint8Array(rgba.length / 4);
  for (let p = 0; p < indices.length; p += 1) {
    const i = p * 4;
    if ((rgba[i + 3] ?? 0) < ALPHA_THRESHOLD) {
      indices[p] = clear;
      continue;
    }
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    const key = (r << 16) | (g << 8) | b;
    let index = lookup.get(key);
    if (index === undefined) {
      index = palette.length;
      lookup.set(key, index);
      palette.push([r, g, b]);
    }
    indices[p] = index;
  }
  return { palette, indices };
}

/** An evenly spaced sample of the solid pixels, opaque, in a buffer gifenc can read. */
function solidSample(rgba: Uint8Array | Uint8ClampedArray, solid: number): Uint8Array {
  const stride = Math.max(1, Math.ceil(solid / SAMPLE_PIXELS));
  const sample = new Uint8Array(Math.ceil(solid / stride) * 4);
  let at = 0;
  let n = 0;
  for (let i = 0; i < rgba.length && at < sample.length; i += 4) {
    if ((rgba[i + 3] ?? 0) < ALPHA_THRESHOLD) continue;
    if (n % stride === 0) {
      sample[at] = rgba[i] ?? 0;
      sample[at + 1] = rgba[i + 1] ?? 0;
      sample[at + 2] = rgba[i + 2] ?? 0;
      sample[at + 3] = 255;
      at += 4;
    }
    n += 1;
  }
  return sample.subarray(0, at).slice();
}

function toByte(value: number | undefined): number {
  const rounded = Math.round(value ?? 0);
  return rounded < 0 ? 0 : rounded > 255 ? 255 : rounded;
}

/**
 * Encodes RGBA pixels as a still GIF. Pictures whose solid pixels use few enough colours keep
 * them exactly; others are quantised to `colors` (less one for the see-through entry when there
 * is one) and dithered as asked. Pixels under `ALPHA_THRESHOLD` become see-through.
 */
export async function encodeStillGif(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  options: StillGifOptions,
): Promise<StillGif> {
  checkGifSize(width, height);
  if (rgba.length !== width * height * 4) throw new ToolError(s.gifBadPixels);
  const colors = Math.min(256, Math.max(2, Math.round(options.colors)));
  const found = census(rgba);
  const hasClear = found.clearPixels > 0;
  const budget = hasClear ? colors - 1 : colors;
  let palette: Palette;
  let indices: Uint8Array;
  const reduced = found.colors > budget;

  if (!reduced) {
    ({ palette, indices } = exactPalette(rgba, Math.max(0, found.colors)));
  } else {
    const { quantize } = await import('gifenc');
    const sample = solidSample(rgba, width * height - found.clearPixels);
    palette = quantize(sample, budget)
      .slice(0, budget)
      .map((entry) => [toByte(entry[0]), toByte(entry[1]), toByte(entry[2])]);
    if (palette.length === 0) palette = [[0, 0, 0]];
    const first = palette[0] ?? [0, 0, 0];
    // Clear pixels take a palette colour exactly, so they add no error of their own to dither.
    const work = new Uint8ClampedArray(rgba);
    for (let i = 0; i < work.length; i += 4) {
      if ((work[i + 3] ?? 0) >= ALPHA_THRESHOLD) continue;
      work[i] = first[0] ?? 0;
      work[i + 1] = first[1] ?? 0;
      work[i + 2] = first[2] ?? 0;
    }
    indices = ditherToPalette(work, width, height, palette, options.dither);
    if (hasClear) {
      const clear = palette.length;
      for (let p = 0; p < indices.length; p += 1) {
        if ((rgba[p * 4 + 3] ?? 0) < ALPHA_THRESHOLD) indices[p] = clear;
      }
    }
  }

  const paletteColors = palette.length;
  let transparentIndex: number | undefined;
  if (hasClear) {
    transparentIndex = palette.length;
    palette = [...palette, [0, 0, 0]];
  }
  const bytes = await encodeIndexedGif({ width, height, indices, palette, transparentIndex });
  return {
    bytes,
    report: {
      partialPixels: found.partialPixels,
      clearPixels: found.clearPixels,
      sourceColors: found.colors,
      paletteColors,
      reduced,
    },
  };
}
