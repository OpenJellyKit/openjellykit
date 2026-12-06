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
 * Finds the nearest palette entry (by squared RGB distance) for a colour, remembering the answer
 * for each 6-bit-per-channel cell, which keeps dithering fast without visible error.
 */
export function nearestFinder(palette: Palette): (r: number, g: number, b: number) => number {
  const cache = new Int16Array(1 << 18).fill(-1);
  return (r, g, b) => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    const known = cache[key] ?? -1;
    if (known >= 0) return known;
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < palette.length; index += 1) {
      const entry = palette[index] ?? [0, 0, 0];
      const dr = r - (entry[0] ?? 0);
      const dg = g - (entry[1] ?? 0);
      const db = b - (entry[2] ?? 0);
      const distance = dr * dr + dg * dg + db * db;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
        if (distance === 0) break;
      }
    }
    cache[key] = best;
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
): Uint8Array {
  const nearest = nearestFinder(palette);
  const out = new Uint8Array(width * height);
  if (dither === 'none' || dither === 'ordered') {
    // A spread of about one palette step either way, so ordered dither mixes neighbours only.
    const spread = dither === 'ordered' ? 255 / Math.cbrt(palette.length) : 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = y * width + x;
        const offset = spread
          ? (((BAYER_4[(y % 4) * 4 + (x % 4)] ?? 0) + 0.5) / 16 - 0.5) * spread
          : 0;
        out[p] = nearest(
          clampByte((rgba[p * 4] ?? 0) + offset),
          clampByte((rgba[p * 4 + 1] ?? 0) + offset),
          clampByte((rgba[p * 4 + 2] ?? 0) + offset),
        );
      }
    }
    return out;
  }
  // Floyd–Steinberg, serpentine, on a float copy so errors are not rounded away.
  const work = new Float32Array(width * height * 3);
  for (let p = 0; p < width * height; p += 1) {
    work[p * 3] = rgba[p * 4] ?? 0;
    work[p * 3 + 1] = rgba[p * 4 + 1] ?? 0;
    work[p * 3 + 2] = rgba[p * 4 + 2] ?? 0;
  }
  const spread = (x: number, y: number, er: number, eg: number, eb: number, share: number) => {
    if (x < 0 || x >= width || y >= height) return;
    const q = (y * width + x) * 3;
    work[q] = (work[q] ?? 0) + er * share;
    work[q + 1] = (work[q + 1] ?? 0) + eg * share;
    work[q + 2] = (work[q + 2] ?? 0) + eb * share;
  };
  for (let y = 0; y < height; y += 1) {
    const forward = y % 2 === 0;
    const step = forward ? 1 : -1;
    for (let i = 0; i < width; i += 1) {
      const x = forward ? i : width - 1 - i;
      const p = y * width + x;
      const r = clampByte(work[p * 3] ?? 0);
      const g = clampByte(work[p * 3 + 1] ?? 0);
      const b = clampByte(work[p * 3 + 2] ?? 0);
      const index = nearest(r, g, b);
      out[p] = index;
      const chosen = palette[index] ?? [0, 0, 0];
      const er = r - (chosen[0] ?? 0);
      const eg = g - (chosen[1] ?? 0);
      const eb = b - (chosen[2] ?? 0);
      spread(x + step, y, er, eg, eb, 7 / 16);
      spread(x - step, y + 1, er, eg, eb, 3 / 16);
      spread(x, y + 1, er, eg, eb, 5 / 16);
      spread(x + step, y + 1, er, eg, eb, 1 / 16);
    }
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
  const shared =
    options.palette === 'shared'
      ? quantize(sharedSample(frames, width * height), options.colors)
      : null;
  const gif = GIFEncoder();
  for (const [index, frame] of frames.entries()) {
    const palette = shared ?? quantize(opaqueCopy(frame.rgba), options.colors);
    const indices = ditherToPalette(frame.rgba, width, height, palette, options.dither);
    gif.writeFrame(indices, width, height, {
      // With a shared palette only the first frame carries it, as the global colour table.
      palette: shared && index > 0 ? null : palette,
      delay: frame.delayMs,
      repeat: repeatField(options.plays),
    });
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
