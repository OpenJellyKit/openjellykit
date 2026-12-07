/**
 * GIF encode engine: turns RGBA frames into an animated GIF with a palette per frame or one
 * shared palette, three dithering modes, per-frame delays and a play count. Pure data in and out
 * (no DOM), so it runs in a worker. The LZW encoder and the colour quantiser are gifenc's. See
 * README.md.
 */

import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Dither = 'none' | 'floyd-steinberg' | 'ordered';
export type PaletteMode = 'per-frame' | 'shared';
export type Palette = number[][];

/** One frame: opaque RGBA pixels, `width × height × 4` bytes, and how long it shows. */
export type GifFrame = { rgba: Uint8Array | Uint8ClampedArray; delayMs: number };

export type GifOptions = {
  width: number;
  height: number;
  /** 2 to 256. */
  colors: number;
  dither: Dither;
  palette: PaletteMode;
  /** How many times the animation plays: 0 for forever, 1 for once. */
  plays: number;
};

export type GifHooks = {
  signal?: AbortSignal;
  /** Called after each frame with the share done, 0 to 1. */
  onProgress?: (fraction: number) => void;
};

export const MAX_GIF_SIDE = 4096;
export const MAX_GIF_FRAMES = 1000;
/** Shorter delays are shown as 100 ms by most browsers, which surprises everyone. */
export const MIN_DELAY_MS = 20;
/** The format stores delays in hundredths of a second in 16 bits. */
export const MAX_DELAY_MS = 655_350;
/** The format stores the repeat count in 16 bits. */
export const MAX_PLAYS = 65_536;
/** At most this many pixels feed a shared palette; more adds time and barely changes it. */
const SHARED_SAMPLE = 1_000_000;

const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function wholeIn(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

/** Throws a `ToolError` for options or frames this engine cannot encode. */
export function checkGif(frames: readonly GifFrame[], options: GifOptions): void {
  if (frames.length === 0) throw new ToolError(s.noFrames);
  if (frames.length > MAX_GIF_FRAMES) throw new ToolError(s.tooManyFrames(MAX_GIF_FRAMES));
  const { width, height } = options;
  if (!wholeIn(width, 1, MAX_GIF_SIDE) || !wholeIn(height, 1, MAX_GIF_SIDE)) {
    throw new ToolError(s.badSize(MAX_GIF_SIDE));
  }
  if (!wholeIn(options.colors, 2, 256)) throw new ToolError(s.badColors);
  if (!wholeIn(options.plays, 0, MAX_PLAYS)) throw new ToolError(s.badPlays(MAX_PLAYS));
  frames.forEach((frame, index) => {
    if (frame.rgba.length !== width * height * 4) throw new ToolError(s.badFrame(index + 1));
    if (!(frame.delayMs >= MIN_DELAY_MS && frame.delayMs <= MAX_DELAY_MS)) {
      throw new ToolError(s.badDelay(MIN_DELAY_MS, MAX_DELAY_MS));
    }
  });
}

/** gifenc's repeat field: -1 writes no loop block (play once), 0 loops forever, n repeats n more. */
export function repeatField(plays: number): number {
  return plays === 0 ? 0 : plays === 1 ? -1 : plays - 1;
}

/**
 * Finds the nearest palette entry (by integer perceptual redmean distance) for a colour,
 * remembering the answer for each 6-bit-per-channel cell, which keeps dithering fast without
 * visible error.
 */
export function nearestFinder(palette: Palette): (r: number, g: number, b: number) => number {
  const len = palette.length;
  if (len <= 1) return () => 0;
  const palR = new Int32Array(len);
  const palG = new Int32Array(len);
  const palB = new Int32Array(len);
  for (let i = 0; i < len; i += 1) {
    const entry = palette[i];
    palR[i] = entry?.[0] ?? 0;
    palG[i] = entry?.[1] ?? 0;
    palB[i] = entry?.[2] ?? 0;
  }
  // Zero-initialised LUT storing `index + 1` (0 means uncached).
  const cache = new Uint16Array(1 << 18);
  return (r, g, b) => {
    const cr = r < 0 ? 0 : r > 255 ? 255 : r | 0;
    const cg = g < 0 ? 0 : g > 255 ? 255 : g | 0;
    const cb = b < 0 ? 0 : b > 255 ? 255 : b | 0;
    const key = ((cr >> 2) << 12) | ((cg >> 2) << 6) | (cb >> 2);
    const known = cache[key] ?? 0;
    if (known !== 0) return known - 1;
    const centerR = ((cr >> 2) << 2) | 2;
    const centerG = ((cg >> 2) << 2) | 2;
    const centerB = ((cb >> 2) << 2) | 2;
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < len; index += 1) {
      const pr = palR[index] ?? 0;
      const pg = palG[index] ?? 0;
      const pb = palB[index] ?? 0;
      const rmean = (centerR + pr) >> 1;
      const dr = centerR - pr;
      const dg = centerG - pg;
      const db = centerB - pb;
      const distance =
        (((512 + rmean) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rmean) * db * db) >> 8);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
        if (distance === 0) break;
      }
    }
    cache[key] = best + 1;
    return best;
  };
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

/** Maps RGBA pixels to palette indices, with the chosen dithering. Alpha is ignored. */
export function ditherToPalette(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  palette: Palette,
  dither: Dither,
  nearest?: (r: number, g: number, b: number) => number,
): Uint8Array {
  const find = nearest ?? nearestFinder(palette);
  const out = new Uint8Array(width * height);
  if (dither === 'none') {
    const total = width * height;
    for (let p = 0, i = 0; p < total; p += 1, i += 4) {
      out[p] = find(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0);
    }
    return out;
  }
  if (dither === 'ordered') {
    // A spread of about one palette step either way, so ordered dither mixes neighbours only.
    const spread = 255 / Math.cbrt(palette.length);
    const bayerOffsets = Float32Array.from(BAYER_4, (v) => ((v + 0.5) / 16 - 0.5) * spread);
    for (let y = 0; y < height; y += 1) {
      const bayerRow = (y & 3) << 2;
      const rowBase = y * width;
      for (let x = 0; x < width; x += 1) {
        const p = rowBase + x;
        const i = p << 2;
        const offset = bayerOffsets[bayerRow | (x & 3)] ?? 0;
        out[p] = find(
          clampByte((rgba[i] ?? 0) + offset),
          clampByte((rgba[i + 1] ?? 0) + offset),
          clampByte((rgba[i + 2] ?? 0) + offset),
        );
      }
    }
    return out;
  }
  // Floyd–Steinberg, serpentine, using a rolling 2-row float buffer (O(width) RAM).
  const palLen = palette.length;
  const palR = new Uint8Array(palLen);
  const palG = new Uint8Array(palLen);
  const palB = new Uint8Array(palLen);
  for (let i = 0; i < palLen; i += 1) {
    const entry = palette[i];
    palR[i] = entry?.[0] ?? 0;
    palG[i] = entry?.[1] ?? 0;
    palB[i] = entry?.[2] ?? 0;
  }
  let curRow = new Float32Array(width * 3);
  let nextRow = new Float32Array(width * 3);
  if (height > 0) {
    for (let x = 0, q = 0, i = 0; x < width; x += 1, q += 3, i += 4) {
      curRow[q] = rgba[i] ?? 0;
      curRow[q + 1] = rgba[i + 1] ?? 0;
      curRow[q + 2] = rgba[i + 2] ?? 0;
    }
  }
  for (let y = 0; y < height; y += 1) {
    const hasNext = y + 1 < height;
    if (hasNext) {
      const nextPixelBase = (y + 1) * width * 4;
      for (let x = 0, q = 0, i = nextPixelBase; x < width; x += 1, q += 3, i += 4) {
        nextRow[q] = rgba[i] ?? 0;
        nextRow[q + 1] = rgba[i + 1] ?? 0;
        nextRow[q + 2] = rgba[i + 2] ?? 0;
      }
    }
    const rowBase = y * width;
    const forward = (y & 1) === 0;
    const step = forward ? 1 : -1;
    for (let i = 0; i < width; i += 1) {
      const x = forward ? i : width - 1 - i;
      const q = x * 3;
      const r = clampByte(curRow[q] ?? 0);
      const g = clampByte(curRow[q + 1] ?? 0);
      const b = clampByte(curRow[q + 2] ?? 0);
      const index = find(r, g, b);
      out[rowBase + x] = index;
      const er = r - (palR[index] ?? 0);
      const eg = g - (palG[index] ?? 0);
      const eb = b - (palB[index] ?? 0);
      const xNext = x + step;
      if (xNext >= 0 && xNext < width) {
        const nq = xNext * 3;
        curRow[nq] = (curRow[nq] ?? 0) + er * (7 / 16);
        curRow[nq + 1] = (curRow[nq + 1] ?? 0) + eg * (7 / 16);
        curRow[nq + 2] = (curRow[nq + 2] ?? 0) + eb * (7 / 16);
      }
      if (hasNext) {
        const xPrev = x - step;
        if (xPrev >= 0 && xPrev < width) {
          const pq = xPrev * 3;
          nextRow[pq] = (nextRow[pq] ?? 0) + er * (3 / 16);
          nextRow[pq + 1] = (nextRow[pq + 1] ?? 0) + eg * (3 / 16);
          nextRow[pq + 2] = (nextRow[pq + 2] ?? 0) + eb * (3 / 16);
        }
        nextRow[q] = (nextRow[q] ?? 0) + er * (5 / 16);
        nextRow[q + 1] = (nextRow[q + 1] ?? 0) + eg * (5 / 16);
        nextRow[q + 2] = (nextRow[q + 2] ?? 0) + eb * (5 / 16);
        if (xNext >= 0 && xNext < width) {
          const nq = xNext * 3;
          nextRow[nq] = (nextRow[nq] ?? 0) + er * (1 / 16);
          nextRow[nq + 1] = (nextRow[nq + 1] ?? 0) + eg * (1 / 16);
          nextRow[nq + 2] = (nextRow[nq + 2] ?? 0) + eb * (1 / 16);
        }
      }
    }
    const tmp = curRow;
    curRow = nextRow;
    nextRow = tmp;
  }
  return out;
}

/** An evenly spaced sample of the pixels of every frame, for one palette that suits them all. */
export function sharedSample(frames: readonly GifFrame[], pixelsPerFrame: number): Uint8Array {
  const total = frames.length * pixelsPerFrame;
  const stride = Math.max(1, Math.ceil(total / SHARED_SAMPLE));
  const sample = new Uint8Array(Math.ceil(total / stride) * 4);
  let at = 0;
  for (let n = 0; n < total; n += stride) {
    const frame = frames[Math.floor(n / pixelsPerFrame)];
    const p = (n % pixelsPerFrame) * 4;
    if (!frame) break;
    sample[at] = frame.rgba[p] ?? 0;
    sample[at + 1] = frame.rgba[p + 1] ?? 0;
    sample[at + 2] = frame.rgba[p + 2] ?? 0;
    sample[at + 3] = 255;
    at += 4;
  }
  return sample.subarray(0, at).slice();
}

/** A fresh, opaque copy whose buffer starts at 0, as gifenc's quantiser reads 32 bits at a time. */
function opaqueCopy(rgba: Uint8Array | Uint8ClampedArray): Uint8Array {
  const copy = new Uint8Array(rgba);
  for (let i = 3; i < copy.length; i += 4) copy[i] = 255;
  return copy;
}

/** Patches the image descriptor's (left, top) position for a non-first frame written by gifenc. */
function patchFrameOrigin(view: Uint8Array, start: number, left: number, top: number): void {
  if (left === 0 && top === 0) return;
  const at = start + 8;
  if (view[at] !== 0x2c) throw new Error('Unexpected GIF layout from the encoder.');
  view[at + 1] = left & 0xff;
  view[at + 2] = left >> 8;
  view[at + 3] = top & 0xff;
  view[at + 4] = top >> 8;
}

/**
 * Encodes the frames as a GIF. Throws a `ToolError` for invalid input (see `checkGif`), and an
 * abort error when `signal` fires between frames.
 */
export async function encodeGif(
  frames: readonly GifFrame[],
  options: GifOptions,
  hooks: GifHooks = {},
): Promise<Uint8Array> {
  checkGif(frames, options);
  const { GIFEncoder, quantize } = await import('gifenc');
  hooks.signal?.throwIfAborted();
  const { width, height } = options;
  const repeat = repeatField(options.plays);
  const multiFrame = frames.length > 1;
  const maxDeltaColors = options.colors === 256 ? 255 : options.colors;
  const gif = GIFEncoder();

  if (options.palette === 'shared') {
    const shared = quantize(
      sharedSample(frames, width * height),
      multiFrame ? maxDeltaColors : options.colors,
    );
    const sharedNearest = nearestFinder(shared);
    const transparentIndex = shared.length;
    const globalPalette = multiFrame ? [...shared, [0, 0, 0]] : shared;
    let prevIndices: Uint8Array | null = null;

    for (const [index, frame] of frames.entries()) {
      const indices = ditherToPalette(
        frame.rgba,
        width,
        height,
        shared,
        options.dither,
        sharedNearest,
      );
      if (index === 0 || !prevIndices) {
        gif.writeFrame(indices, width, height, {
          palette: globalPalette,
          delay: frame.delayMs,
          repeat,
        });
      } else {
        let minX = width;
        let minY = height;
        let maxX = -1;
        let maxY = -1;
        let changedCount = 0;
        for (let y = 0; y < height; y += 1) {
          const rowBase = y * width;
          for (let x = 0; x < width; x += 1) {
            const p = rowBase + x;
            if (indices[p] !== prevIndices[p]) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
              changedCount += 1;
            }
          }
        }
        if (changedCount === 0) {
          // Identical to previous frame: emit a minimal 1×1 transparent no-op sub-frame.
          gif.writeFrame(Uint8Array.of(transparentIndex), 1, 1, {
            palette: null,
            delay: frame.delayMs,
            repeat,
            transparent: true,
            transparentIndex,
            dispose: 1,
          });
        } else {
          const cropW = maxX - minX + 1;
          const cropH = maxY - minY + 1;
          const cropArea = cropW * cropH;
          const unchangedInCrop = cropArea - changedCount;
          if (
            minX === 0 &&
            minY === 0 &&
            cropW === width &&
            cropH === height &&
            unchangedInCrop === 0
          ) {
            gif.writeFrame(indices, width, height, {
              palette: null,
              delay: frame.delayMs,
              repeat,
            });
          } else {
            const subIndices = new Uint8Array(cropArea);
            for (let sy = 0; sy < cropH; sy += 1) {
              const srcRow = (minY + sy) * width + minX;
              const dstRow = sy * cropW;
              for (let sx = 0; sx < cropW; sx += 1) {
                const p = srcRow + sx;
                const cur = indices[p] ?? 0;
                subIndices[dstRow + sx] = cur === prevIndices[p] ? transparentIndex : cur;
              }
            }
            const start = gif.bytesView().length;
            const useTransparent = unchangedInCrop > 0;
            gif.writeFrame(subIndices, cropW, cropH, {
              palette: null,
              delay: frame.delayMs,
              repeat,
              transparent: useTransparent,
              transparentIndex: useTransparent ? transparentIndex : 0,
              dispose: useTransparent ? 1 : 0,
            });
            patchFrameOrigin(gif.bytesView(), start, minX, minY);
          }
        }
      }
      prevIndices = indices;
      hooks.onProgress?.((index + 1) / frames.length);
      hooks.signal?.throwIfAborted();
    }
    gif.finish();
    return gif.bytes();
  }

  // Per-frame palette mode: track decoded canvas RGB so dirty-rect cropping works across palettes.
  const prevCanvasRgb = multiFrame ? new Uint8Array(width * height * 3) : null;
  for (const [index, frame] of frames.entries()) {
    const targetColors = index > 0 && multiFrame ? maxDeltaColors : options.colors;
    const palette = quantize(opaqueCopy(frame.rgba), targetColors);
    const indices = ditherToPalette(frame.rgba, width, height, palette, options.dither);
    if (index === 0 || !prevCanvasRgb) {
      gif.writeFrame(indices, width, height, {
        palette,
        delay: frame.delayMs,
        repeat,
      });
      if (prevCanvasRgb) {
        const palLen = palette.length;
        const palR = new Uint8Array(palLen);
        const palG = new Uint8Array(palLen);
        const palB = new Uint8Array(palLen);
        for (let i = 0; i < palLen; i += 1) {
          const entry = palette[i];
          palR[i] = entry?.[0] ?? 0;
          palG[i] = entry?.[1] ?? 0;
          palB[i] = entry?.[2] ?? 0;
        }
        const total = width * height;
        for (let p = 0, q = 0; p < total; p += 1, q += 3) {
          const idx = indices[p] ?? 0;
          prevCanvasRgb[q] = palR[idx] ?? 0;
          prevCanvasRgb[q + 1] = palG[idx] ?? 0;
          prevCanvasRgb[q + 2] = palB[idx] ?? 0;
        }
      }
    } else {
      const palLen = palette.length;
      const palR = new Uint8Array(palLen);
      const palG = new Uint8Array(palLen);
      const palB = new Uint8Array(palLen);
      for (let i = 0; i < palLen; i += 1) {
        const entry = palette[i];
        palR[i] = entry?.[0] ?? 0;
        palG[i] = entry?.[1] ?? 0;
        palB[i] = entry?.[2] ?? 0;
      }
      let minX = width;
      let minY = height;
      let maxX = -1;
      let maxY = -1;
      let changedCount = 0;
      for (let y = 0; y < height; y += 1) {
        const rowBase = y * width;
        for (let x = 0; x < width; x += 1) {
          const p = rowBase + x;
          const idx = indices[p] ?? 0;
          const q = p * 3;
          if (
            palR[idx] !== prevCanvasRgb[q] ||
            palG[idx] !== prevCanvasRgb[q + 1] ||
            palB[idx] !== prevCanvasRgb[q + 2]
          ) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            changedCount += 1;
          }
        }
      }
      if (changedCount === 0) {
        // Identical to previous canvas: emit a minimal 1×1 transparent sub-frame using global table.
        gif.writeFrame(Uint8Array.of(0), 1, 1, {
          palette: null,
          delay: frame.delayMs,
          repeat,
          transparent: true,
          transparentIndex: 0,
          dispose: 1,
        });
      } else {
        const cropW = maxX - minX + 1;
        const cropH = maxY - minY + 1;
        const cropArea = cropW * cropH;
        const unchangedInCrop = cropArea - changedCount;
        if (
          minX === 0 &&
          minY === 0 &&
          cropW === width &&
          cropH === height &&
          unchangedInCrop === 0
        ) {
          gif.writeFrame(indices, width, height, {
            palette,
            delay: frame.delayMs,
            repeat,
          });
          const total = width * height;
          for (let p = 0, q = 0; p < total; p += 1, q += 3) {
            const idx = indices[p] ?? 0;
            prevCanvasRgb[q] = palR[idx] ?? 0;
            prevCanvasRgb[q + 1] = palG[idx] ?? 0;
            prevCanvasRgb[q + 2] = palB[idx] ?? 0;
          }
        } else {
          const useTransparent =
            unchangedInCrop > 0 &&
            palLen < 256 &&
            (tableBits(palLen + 1) === tableBits(palLen) || unchangedInCrop >= 16);
          const transIdx = palLen;
          const subIndices = new Uint8Array(cropArea);
          for (let sy = 0; sy < cropH; sy += 1) {
            const srcRow = (minY + sy) * width + minX;
            const dstRow = sy * cropW;
            for (let sx = 0; sx < cropW; sx += 1) {
              const p = srcRow + sx;
              const idx = indices[p] ?? 0;
              const q = p * 3;
              const r = palR[idx] ?? 0;
              const g = palG[idx] ?? 0;
              const b = palB[idx] ?? 0;
              if (
                r === prevCanvasRgb[q] &&
                g === prevCanvasRgb[q + 1] &&
                b === prevCanvasRgb[q + 2]
              ) {
                subIndices[dstRow + sx] = useTransparent ? transIdx : idx;
              } else {
                subIndices[dstRow + sx] = idx;
                prevCanvasRgb[q] = r;
                prevCanvasRgb[q + 1] = g;
                prevCanvasRgb[q + 2] = b;
              }
            }
          }
          const start = gif.bytesView().length;
          gif.writeFrame(subIndices, cropW, cropH, {
            palette: useTransparent ? [...palette, [0, 0, 0]] : palette,
            delay: frame.delayMs,
            repeat,
            transparent: useTransparent,
            transparentIndex: useTransparent ? transIdx : 0,
            dispose: useTransparent ? 1 : 0,
          });
          patchFrameOrigin(gif.bytesView(), start, minX, minY);
        }
      }
    }
    hooks.onProgress?.((index + 1) / frames.length);
    hooks.signal?.throwIfAborted();
  }
  gif.finish();
  return gif.bytes();
}

/** A still picture that already has its palette: one index per pixel, row by row. */
export type IndexedImage = {
  width: number;
  height: number;
  indices: Uint8Array;
  /** 1 to 256 `[r, g, b]` entries, each channel 0–255. Written exactly as given. */
  palette: Palette;
  /** The palette entry shown as see-through, if any. */
  transparentIndex?: number;
};

/** Throws a `ToolError` for an indexed picture this engine cannot write. */
export function checkIndexedImage(image: IndexedImage): void {
  const { width, height, indices, palette, transparentIndex } = image;
  if (!wholeIn(width, 1, MAX_GIF_SIDE) || !wholeIn(height, 1, MAX_GIF_SIDE)) {
    throw new ToolError(s.badSize(MAX_GIF_SIDE));
  }
  if (palette.length < 1 || palette.length > 256) throw new ToolError(s.badPaletteSize);
  for (const entry of palette) {
    if (entry.length !== 3 || !entry.every((channel) => wholeIn(channel, 0, 255))) {
      throw new ToolError(s.badPaletteEntry);
    }
  }
  if (indices.length !== width * height) throw new ToolError(s.badFrame(1));
  for (const index of indices) {
    if (index >= palette.length) throw new ToolError(s.badIndex);
  }
  if (transparentIndex !== undefined && !wholeIn(transparentIndex, 0, palette.length - 1)) {
    throw new ToolError(s.badIndex);
  }
}

/**
 * Encodes one still frame with exactly the palette given: no quantising, no dithering, so every
 * colour survives (pixel art, icons). `transparentIndex` makes that entry see-through.
 */
export async function encodeIndexedGif(image: IndexedImage): Promise<Uint8Array> {
  checkIndexedImage(image);
  const { GIFEncoder } = await import('gifenc');
  const gif = GIFEncoder();
  const transparent = image.transparentIndex !== undefined;
  gif.writeFrame(image.indices, image.width, image.height, {
    palette: image.palette.map((entry) => [...entry]),
    repeat: -1,
    transparent,
    transparentIndex: image.transparentIndex ?? 0,
  });
  gif.finish();
  return gif.bytes();
}

/** One frame of an animation that already has its palette: a rectangle of the picture. */
export type IndexedFrame = IndexedImage & {
  /** How long the frame shows, `MIN_DELAY_MS` to `MAX_DELAY_MS`; stored in hundredths. */
  delayMs: number;
  /**
   * What happens to the frame's rectangle before the next frame is drawn: 0 or 1 leave it, 2
   * clears it to transparent, 3 puts back what was under it. Default 2 for a frame with a
   * `transparentIndex` (so see-through parts of whole pictures stay see-through), otherwise 1.
   */
  dispose?: 0 | 1 | 2 | 3;
  /** Where the rectangle sits on the picture. Default 0, 0. */
  left?: number;
  top?: number;
};

export type IndexedAnimationOptions = {
  /** The whole picture (the logical screen). Default: the first frame's size. */
  width?: number;
  height?: number;
  /** How many times the animation plays: 0 for forever, 1 for once (no loop block). */
  plays: number;
};

/** The colour table size field: a table holds 2^(n + 1) entries. */
function tableBits(entries: number): number {
  return Math.max(Math.ceil(Math.log2(entries)), 1);
}

function samePalette(a: Palette, b: Palette): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((entry, i) => {
    const other = b[i] ?? [];
    return entry[0] === other[0] && entry[1] === other[1] && entry[2] === other[2];
  });
}

function screenOf(frames: readonly IndexedFrame[], options: IndexedAnimationOptions) {
  const first = frames[0];
  return {
    width: options.width ?? (first ? (first.left ?? 0) + first.width : 0),
    height: options.height ?? (first ? (first.top ?? 0) + first.height : 0),
  };
}

/** Throws a `ToolError` for an indexed animation this engine cannot write. */
export function checkIndexedAnimation(
  frames: readonly IndexedFrame[],
  options: IndexedAnimationOptions,
): void {
  if (frames.length === 0) throw new ToolError(s.noFrames);
  if (frames.length > MAX_GIF_FRAMES) throw new ToolError(s.tooManyFrames(MAX_GIF_FRAMES));
  const screen = screenOf(frames, options);
  if (!wholeIn(screen.width, 1, MAX_GIF_SIDE) || !wholeIn(screen.height, 1, MAX_GIF_SIDE)) {
    throw new ToolError(s.badSize(MAX_GIF_SIDE));
  }
  if (!wholeIn(options.plays, 0, MAX_PLAYS)) throw new ToolError(s.badPlays(MAX_PLAYS));
  frames.forEach((frame, index) => {
    if (frame.indices.length !== frame.width * frame.height) {
      throw new ToolError(s.badFrame(index + 1));
    }
    checkIndexedImage(frame);
    const left = frame.left ?? 0;
    const top = frame.top ?? 0;
    if (
      !wholeIn(left, 0, screen.width - frame.width) ||
      !wholeIn(top, 0, screen.height - frame.height)
    ) {
      throw new ToolError(s.badPlacement(index + 1));
    }
    if (!(frame.delayMs >= MIN_DELAY_MS && frame.delayMs <= MAX_DELAY_MS)) {
      throw new ToolError(s.badDelay(MIN_DELAY_MS, MAX_DELAY_MS));
    }
    if (frame.dispose !== undefined && !wholeIn(frame.dispose, 0, 3)) {
      throw new ToolError(s.badDisposal);
    }
  });
}

/**
 * Encodes an animation whose frames already have their palettes, writing every colour exactly:
 * no quantising, no dithering. Each frame is a rectangle placed on the picture, with its own
 * delay, disposal and see-through entry; the first frame's palette becomes the global table, and
 * a later frame whose palette is the same uses it instead of carrying its own. Throws a
 * `ToolError` for invalid input (see `checkIndexedAnimation`), and an abort error when `signal`
 * fires between frames.
 */
export async function encodeIndexedAnimation(
  frames: readonly IndexedFrame[],
  options: IndexedAnimationOptions,
  hooks: GifHooks = {},
): Promise<Uint8Array> {
  checkIndexedAnimation(frames, options);
  const { GIFEncoder } = await import('gifenc');
  hooks.signal?.throwIfAborted();
  const screen = screenOf(frames, options);
  const repeat = repeatField(options.plays);
  const first = frames[0];
  const global = first ? first.palette : [];
  const gif = GIFEncoder();
  for (const [index, frame] of frames.entries()) {
    const start = gif.bytesView().length;
    const ownTable = index === 0 || !samePalette(frame.palette, global);
    const transparent = frame.transparentIndex !== undefined;
    gif.writeFrame(frame.indices, frame.width, frame.height, {
      palette: ownTable ? frame.palette.map((entry) => [...entry]) : null,
      delay: frame.delayMs,
      repeat,
      transparent,
      transparentIndex: frame.transparentIndex ?? 0,
      dispose: frame.dispose ?? (transparent ? 2 : 1),
    });
    // gifenc places every frame at 0, 0 and sizes the screen by the first frame, so the image
    // descriptor's position (after the header parts it wrote and the 8-byte control block) and
    // the screen size are set here.
    const header =
      index === 0 ? 6 + 7 + 3 * (1 << tableBits(frame.palette.length)) + (repeat >= 0 ? 19 : 0) : 0;
    const view = gif.bytesView();
    const at = start + header + 8;
    if (view[at] !== 0x2c) throw new Error('Unexpected GIF layout from the encoder.');
    const left = frame.left ?? 0;
    const top = frame.top ?? 0;
    view.set([left & 0xff, left >> 8, top & 0xff, top >> 8], at + 1);
    if (index === 0) {
      view.set(
        [screen.width & 0xff, screen.width >> 8, screen.height & 0xff, screen.height >> 8],
        6,
      );
    }
    hooks.onProgress?.((index + 1) / frames.length);
    hooks.signal?.throwIfAborted();
  }
  gif.finish();
  return gif.bytes();
}
