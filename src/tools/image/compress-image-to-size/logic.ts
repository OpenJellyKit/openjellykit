import type { EncodeType, Size } from '@/engines/image-canvas';
import { outputName } from '@/engines/image-output';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Bytes in one KB as this tool counts it: 1,000, the stricter of the two readings forms use. */
export const BYTES_PER_KB = 1000;

/** Below this many pixels on the longest side a picture is no longer worth sending. */
export const MIN_SIDE = 16;

/** Most rounds of shrinking before giving up; each round costs a handful of encodes. */
export const MAX_ROUNDS = 12;

/** Encodes the picture drawn at `size` at a quality from 1 to 100. */
export type SizedEncoder = (size: Size, quality: number) => Promise<Blob>;

export type FitOptions = {
  maxBytes: number;
  /** 1 to 100: the search never goes below it. */
  minQuality: number;
  /** When even `minQuality` is too big, scale the picture down rather than fail. */
  allowResize: boolean;
};

export type FitResult = {
  blob: Blob;
  quality: number;
  size: Size;
  /** How many encodes it took. */
  attempts: number;
  /** True when the picture had to be made smaller than the source. */
  resized: boolean;
};

/** The target in bytes, refusing anything under 1 KB or not a number. */
export function targetBytes(targetKb: number): number {
  if (!(Number.isFinite(targetKb) && targetKb >= 1)) throw new ToolError(s.badTarget);
  return Math.floor(targetKb * BYTES_PER_KB);
}

/**
 * How much to scale each side by so that a file of `bytes` comes down to about `maxBytes`. File
 * size follows the pixel count roughly, so the side scales with the square root; the margin makes
 * the next try likely to fit, so every round shrinks by at least 5 %. The floor keeps one wild
 * measurement from collapsing the picture in a single step.
 */
export function shrinkFactor(bytes: number, maxBytes: number): number {
  const factor = Math.sqrt(Math.min(1, maxBytes / bytes)) * 0.95;
  return Math.max(0.05, factor);
}

export function scaleSize(size: Size, factor: number): Size {
  return {
    width: Math.max(1, Math.round(size.width * factor)),
    height: Math.max(1, Math.round(size.height * factor)),
  };
}

/**
 * The best file at most `maxBytes`: the highest quality (from `minQuality` to 100) that fits at
 * the source size; if none does and resizing is allowed, the picture is scaled down and the
 * search repeated until it fits. Assumes size grows with quality and with pixel count, as it does
 * for JPEG and WebP; where an encoder is not quite monotonic the result still fits.
 */
export async function fitToBytes(
  source: Size,
  options: FitOptions,
  encode: SizedEncoder,
  signal?: AbortSignal,
): Promise<FitResult> {
  const { maxBytes, allowResize } = options;
  if (!(Number.isFinite(maxBytes) && maxBytes >= 1)) throw new ToolError(s.badTarget);
  const minQuality = Math.min(100, Math.max(1, Math.round(options.minQuality) || 1));
  let attempts = 0;
  const run = async (size: Size, quality: number) => {
    signal?.throwIfAborted();
    attempts += 1;
    return encode(size, quality);
  };

  let size: Size = { width: source.width, height: source.height };
  for (let round = 0; round <= MAX_ROUNDS; round++) {
    const resized = round > 0;
    // At the source size the common case, an image already small enough, costs one encode.
    const top = resized ? null : await run(size, 100);
    if (top && top.size <= maxBytes) return { blob: top, quality: 100, size, attempts, resized };
    const bottom = top && minQuality === 100 ? top : await run(size, minQuality);
    if (bottom.size <= maxBytes) {
      // Invariant: `low` fits; `high` does not, or is past 100 and untried.
      let low = minQuality;
      let best = bottom;
      let high = top ? 100 : 101;
      while (high - low > 1) {
        const middle = Math.floor((low + high) / 2);
        const blob = await run(size, middle);
        if (blob.size <= maxBytes) {
          low = middle;
          best = blob;
        } else {
          high = middle;
        }
      }
      return { blob: best, quality: low, size, attempts, resized };
    }
    if (!allowResize) {
      throw new ToolError(s.tooBigAtLowest(bottom.size, maxBytes), {
        detail: s.tooBigAtLowestHelp,
      });
    }
    const next = scaleSize(size, shrinkFactor(bottom.size, maxBytes));
    if (Math.max(next.width, next.height) < MIN_SIDE) break;
    size = next;
  }
  throw new ToolError(s.cannotReach(maxBytes), { detail: s.cannotReachHelp });
}

/** "holiday.jpg" for 50 KB as JPEG -> "holiday-50kb.jpg". */
export function sizedName(inputName: string, type: EncodeType, targetKb: number): string {
  return outputName(inputName, type, code`-${Math.floor(targetKb)}kb`);
}

export function outputType(format: Options['format']): EncodeType {
  return format === 'webp' ? 'image/webp' : 'image/jpeg';
}

/** The note shown beside each file in the queue. */
export function describeSource(size: Size, animated: boolean): string {
  return animated ? s.animated(size.width, size.height) : s.dimensions(size.width, size.height);
}
