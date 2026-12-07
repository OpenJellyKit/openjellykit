/**
 * GIF decode engine: an original GIF87a/89a reader in plain TypeScript. `readGif` walks the block
 * structure without decompressing anything (cheap enough to describe a file); `frameIndices`,
 * `frameRgba` and `composeGif` decode on demand. Every frame `composeGif` yields is the whole
 * picture a viewer shows at that moment, with each disposal method applied. Pure data in and out
 * (no DOM), so it runs in a worker. See README.md.
 */

import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { interlacedRows, lzwDecode } from './lzw';
import { s } from './strings';

/** 0 unspecified and 1 keep: leave the frame; 2 clear its area; 3 put back what was there. */
export type GifDisposal = 0 | 1 | 2 | 3;

export type GifFrame = {
  /** 0-based position in the file. */
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** As stored: hundredths of a second, times ten. 0 when the file gives none. */
  delayMs: number;
  disposal: GifDisposal;
  /** Palette index drawn as see-through, or null. */
  transparentIndex: number | null;
  interlaced: boolean;
  /** RGB triplets: the frame's own table, else the global one, else empty. */
  palette: Uint8Array;
  localPalette: boolean;
  minCodeSize: number;
  /** The compressed image data, sub-blocks joined. */
  data: Uint8Array;
};

export type GifFile = {
  version: '87a' | '89a';
  /** The picture's size: the logical screen, grown to the first frame if that is larger. */
  width: number;
  height: number;
  backgroundIndex: number;
  globalPalette: Uint8Array | null;
  /** The loop count field as stored: null without one, 0 for forever, n for n repeats. */
  loopCount: number | null;
  /** How many times a browser plays it: 0 forever, else loop count + 1 (1 with no field). */
  plays: number;
  frames: GifFrame[];
  /** Sum of the stored delays. */
  durationMs: number;
  /** The file ended early or held something unreadable; the frames before it are kept. */
  truncated: boolean;
  /** More frames than `maxFrames`: only the first `maxFrames` are listed. */
  capped: boolean;
};

export type ReadGifOptions = {
  /** Frames past this many are left out and `capped` is set. Default 5,000. */
  maxFrames?: number;
  /** Largest picture or frame, in pixels. Default 4096 × 4096. */
  maxPixels?: number;
};

export const DEFAULT_MAX_FRAMES = 5000;
export const DEFAULT_MAX_PIXELS = 4096 * 4096;

class Truncated extends Error {}

class Reader {
  at = 0;
  constructor(readonly bytes: Uint8Array) {}
  byte(): number {
    const value = this.bytes[this.at];
    if (value === undefined) throw new Truncated();
    this.at += 1;
    return value;
  }
  u16(): number {
    return this.byte() | (this.byte() << 8);
  }
  take(length: number): Uint8Array {
    if (this.at + length > this.bytes.length) throw new Truncated();
    const part = this.bytes.subarray(this.at, this.at + length);
    this.at += length;
    return part;
  }
  /** Sub-blocks up to the empty one, joined. */
  blocks(): Uint8Array {
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const size = this.byte();
      if (size === 0) break;
      const part = this.take(size);
      parts.push(part);
      total += size;
    }
    if (parts.length === 1) return parts[0] ?? new Uint8Array(0);
    const joined = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
      joined.set(part, offset);
      offset += part.length;
    }
    return joined;
  }
  skipBlocks(): void {
    for (;;) {
      const size = this.byte();
      if (size === 0) return;
      this.take(size);
    }
  }
}

/** The sub-blocks from `start` to the terminator or end of a truncated file, the last one partial. */
export function partialBlocks(bytes: Uint8Array, start: number): Uint8Array {
  const out = new Uint8Array(Math.max(0, bytes.length - start));
  let length = 0;
  let at = start;
  while (at < bytes.length) {
    const size = bytes[at] ?? 0;
    if (size === 0) break;
    const part = bytes.subarray(at + 1, Math.min(bytes.length, at + 1 + size));
    out.set(part, length);
    length += part.length;
    at += 1 + size;
  }
  return out.subarray(0, length);
}

function tooLarge(width: number, height: number, maxPixels: number): ToolError {
  return new ToolError(s.tooLarge(width, height), {
    detail: s.pixelLimit(formatNumber(maxPixels / 1e6, 1)),
  });
}

/**
 * Reads a GIF's structure: size, palettes, loop count and every frame's placement, timing,
 * disposal and compressed data. Nothing is decompressed. Throws a `ToolError` for a file that is
 * not a GIF, one too damaged to hold a single frame, and one larger than `maxPixels`.
 */
export function readGif(bytes: Uint8Array, options: ReadGifOptions = {}): GifFile {
  const maxFrames = Math.max(1, options.maxFrames ?? DEFAULT_MAX_FRAMES);
  const maxPixels = options.maxPixels ?? DEFAULT_MAX_PIXELS;
  const signature = String.fromCharCode(...bytes.subarray(0, 6));
  if (signature !== 'GIF87a' && signature !== 'GIF89a') {
    throw new ToolError(s.notGif, { detail: s.notGifDetail });
  }
  const reader = new Reader(bytes);
  reader.at = 6;
  let screenWidth: number;
  let screenHeight: number;
  let backgroundIndex: number;
  let globalPalette: Uint8Array | null = null;
  try {
    screenWidth = reader.u16();
    screenHeight = reader.u16();
    const packed = reader.byte();
    backgroundIndex = reader.byte();
    reader.byte(); // pixel aspect ratio, which no browser applies
    if (packed & 0x80) globalPalette = reader.take(3 * (1 << ((packed & 7) + 1)));
  } catch {
    throw new ToolError(s.damaged);
  }

  const frames: GifFrame[] = [];
  let loopCount: number | null = null;
  let truncated = false;
  let capped = false;
  let control: { delayMs: number; disposal: GifDisposal; transparentIndex: number | null } | null =
    null;

  try {
    for (;;) {
      const block = reader.byte();
      if (block === 0x3b) break;
      if (block === 0x21) {
        const label = reader.byte();
        if (label === 0xf9) {
          const data = reader.blocks();
          const flags = data[0] ?? 0;
          const disposal = (flags >> 2) & 7;
          control = {
            delayMs: ((data[1] ?? 0) | ((data[2] ?? 0) << 8)) * 10,
            disposal: disposal <= 3 ? (disposal as GifDisposal) : 0,
            transparentIndex: flags & 1 ? (data[3] ?? 0) : null,
          };
        } else if (label === 0xff) {
          const size = reader.byte();
          const id = size > 0 ? String.fromCharCode(...reader.take(size)) : '';
          if (id === 'NETSCAPE2.0' || id === 'ANIMEXTS1.0') {
            for (;;) {
              const length = reader.byte();
              if (length === 0) break;
              const sub = reader.take(length);
              if (sub[0] === 1 && sub.length >= 3) loopCount = (sub[1] ?? 0) | ((sub[2] ?? 0) << 8);
            }
          } else if (size > 0) {
            reader.skipBlocks();
          }
        } else {
          reader.skipBlocks();
        }
        continue;
      }
      if (block !== 0x2c) {
        // Not a block GIF defines: what follows cannot be trusted.
        truncated = true;
        break;
      }
      const left = reader.u16();
      const top = reader.u16();
      const width = reader.u16();
      const height = reader.u16();
      const packed = reader.byte();
      const localPalette = packed & 0x80 ? reader.take(3 * (1 << ((packed & 7) + 1))) : null;
      const minCodeSize = reader.byte();
      if (width * height > maxPixels) throw tooLarge(width, height, maxPixels);
      if (frames.length >= maxFrames) {
        capped = true;
        break;
      }
      const start = reader.at;
      let data: Uint8Array;
      try {
        data = reader.blocks();
      } catch (error) {
        if (!(error instanceof Truncated)) throw error;
        // Keep what arrived of a frame cut short, as browsers draw it.
        data = partialBlocks(bytes, start);
        truncated = true;
      }
      frames.push({
        index: frames.length,
        left,
        top,
        width,
        height,
        delayMs: control?.delayMs ?? 0,
        disposal: control?.disposal ?? 0,
        transparentIndex: control?.transparentIndex ?? null,
        interlaced: Boolean(packed & 0x40),
        palette: localPalette ?? globalPalette ?? new Uint8Array(0),
        localPalette: localPalette !== null,
        minCodeSize,
        data,
      });
      control = null;
      if (truncated) break;
    }
  } catch (error) {
    if (!(error instanceof Truncated)) throw error;
    truncated = true;
  }

  const first = frames[0];
  if (!first) throw new ToolError(truncated ? s.damaged : s.noFrames);
  const width = Math.max(screenWidth, first.width);
  const height = Math.max(screenHeight, first.height);
  if (width * height > maxPixels) throw tooLarge(width, height, maxPixels);
  return {
    version: signature === 'GIF87a' ? '87a' : '89a',
    width,
    height,
    backgroundIndex,
    globalPalette,
    loopCount,
    plays: loopCount === null ? 1 : loopCount === 0 ? 0 : loopCount + 1,
    frames,
    durationMs: frames.reduce((sum, frame) => sum + frame.delayMs, 0),
    truncated,
    capped,
  };
}

/**
 * How long browsers really show a frame: delays under 20 ms (including none) are shown for
 * 100 ms by Chromium, Firefox and Safari alike.
 */
export function shownDelayMs(delayMs: number): number {
  return delayMs < 20 ? 100 : delayMs;
}

/** Total time one play takes in a browser, with `shownDelayMs` applied to every frame. */
export function shownDurationMs(gif: Pick<GifFile, 'frames'>): number {
  return gif.frames.reduce((sum, frame) => sum + shownDelayMs(frame.delayMs), 0);
}

export type FrameIndices = {
  /** Palette indices in display order, `width × height`. */
  indices: Uint8Array;
  /** Pixels decoded; fewer than `width × height` when the data ran out. */
  written: number;
};

/** Decompresses one frame into palette indices, un-interlaced. */
export function frameIndices(frame: GifFrame): FrameIndices {
  const count = frame.width * frame.height;
  if (frame.minCodeSize < 1 || frame.minCodeSize > 8) {
    throw new ToolError(s.badFrameData(frame.index + 1));
  }
  const { indices, written } = lzwDecode(frame.data, frame.minCodeSize, count);
  if (!frame.interlaced || frame.height < 2) return { indices, written };
  const rows = interlacedRows(frame.height);
  const ordered = new Uint8Array(count);
  // Rows never decoded stay marked as missing by `written`, counted in stored order.
  for (let stored = 0; stored < frame.height; stored += 1) {
    const row = rows[stored] ?? 0;
    ordered.set(
      indices.subarray(stored * frame.width, (stored + 1) * frame.width),
      row * frame.width,
    );
  }
  return { indices: ordered, written };
}

/** Whether the pixel at display position `p` of an interlaced or plain frame was decoded. */
function decodedMask(frame: GifFrame, written: number): Uint8Array | null {
  const count = frame.width * frame.height;
  if (written >= count) return null;
  const mask = new Uint8Array(count);
  if (!frame.interlaced || frame.height < 2) {
    mask.fill(1, 0, written);
    return mask;
  }
  const rows = interlacedRows(frame.height);
  for (let stored = 0; stored * frame.width < written; stored += 1) {
    const row = rows[stored] ?? 0;
    const length = Math.min(frame.width, written - stored * frame.width);
    mask.fill(1, row * frame.width, row * frame.width + length);
  }
  return mask;
}

/**
 * One frame on its own, `width × height` RGBA: transparent where the frame is see-through,
 * where an index has no colour in the palette, and where the data ran out.
 */
export function frameRgba(frame: GifFrame): Uint8ClampedArray {
  const { indices, written } = frameIndices(frame);
  const mask = decodedMask(frame, written);
  const rgba = new Uint8ClampedArray(frame.width * frame.height * 4);
  const colors = frame.palette.length / 3;
  for (let p = 0; p < indices.length; p += 1) {
    if (mask && !mask[p]) continue;
    const index = indices[p] ?? 0;
    if (index === frame.transparentIndex || index >= colors) continue;
    rgba[p * 4] = frame.palette[index * 3] ?? 0;
    rgba[p * 4 + 1] = frame.palette[index * 3 + 1] ?? 0;
    rgba[p * 4 + 2] = frame.palette[index * 3 + 2] ?? 0;
    rgba[p * 4 + 3] = 255;
  }
  return rgba;
}

export type ComposedFrame = {
  index: number;
  /** The whole picture as shown, `gif.width × gif.height` RGBA. A fresh copy each time. */
  rgba: Uint8ClampedArray;
  delayMs: number;
};

export type ComposeOptions = {
  /** First frame to yield, 0-based. Earlier frames are still drawn, as later ones build on them. */
  from?: number;
  /** Last frame to yield, 0-based, inclusive. */
  to?: number;
};

type Rect = { x0: number; y0: number; x1: number; y1: number };

function clip(frame: GifFrame, width: number, height: number): Rect {
  return {
    x0: Math.min(frame.left, width),
    y0: Math.min(frame.top, height),
    x1: Math.min(frame.left + frame.width, width),
    y1: Math.min(frame.top + frame.height, height),
  };
}

/**
 * The frames as a viewer sees them: each drawn over what the one before left, after that one's
 * disposal (2 clears its area to transparent, as browsers do, rather than to the background
 * colour; 3 restores what was under it). Parts of a frame outside the picture are cut off.
 */
export function* composeGif(
  gif: GifFile,
  options: ComposeOptions = {},
): Generator<ComposedFrame, void, undefined> {
  const { width, height } = gif;
  const last = Math.min(options.to ?? gif.frames.length - 1, gif.frames.length - 1);
  const from = Math.max(0, options.from ?? 0);
  const canvas = new Uint8ClampedArray(width * height * 4);
  let pending: { rect: Rect; disposal: GifDisposal; saved: Uint8ClampedArray | null } | null = null;

  for (let n = 0; n <= last; n += 1) {
    const frame = gif.frames[n];
    if (!frame) break;
    if (pending) {
      const { rect, disposal, saved } = pending;
      const rowBytes = (rect.x1 - rect.x0) * 4;
      for (let y = rect.y0; y < rect.y1; y += 1) {
        const start = (y * width + rect.x0) * 4;
        if (disposal === 2) canvas.fill(0, start, start + rowBytes);
        else if (saved)
          canvas.set(saved.subarray((y - rect.y0) * rowBytes, (y - rect.y0 + 1) * rowBytes), start);
      }
      pending = null;
    }

    const rect = clip(frame, width, height);
    const rowBytes = (rect.x1 - rect.x0) * 4;
    let saved: Uint8ClampedArray | null = null;
    if (frame.disposal === 3 && rowBytes > 0) {
      saved = new Uint8ClampedArray(rowBytes * (rect.y1 - rect.y0));
      for (let y = rect.y0; y < rect.y1; y += 1) {
        const start = (y * width + rect.x0) * 4;
        saved.set(canvas.subarray(start, start + rowBytes), (y - rect.y0) * rowBytes);
      }
    }

    if (rowBytes > 0 && rect.y1 > rect.y0) {
      const pixels = frameRgba(frame);
      for (let y = rect.y0; y < rect.y1; y += 1) {
        for (let x = rect.x0; x < rect.x1; x += 1) {
          const source = ((y - frame.top) * frame.width + (x - frame.left)) * 4;
          if (pixels[source + 3] === 0) continue;
          const target = (y * width + x) * 4;
          canvas[target] = pixels[source] ?? 0;
          canvas[target + 1] = pixels[source + 1] ?? 0;
          canvas[target + 2] = pixels[source + 2] ?? 0;
          canvas[target + 3] = 255;
        }
      }
    }

    if (n >= from) yield { index: n, rgba: canvas.slice(), delayMs: frame.delayMs };
    if (frame.disposal === 2 || frame.disposal === 3) {
      pending = { rect, disposal: frame.disposal, saved };
    }
  }
}
