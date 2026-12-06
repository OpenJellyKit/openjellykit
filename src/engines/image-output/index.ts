/**
 * Image output engine: decides what a batch image tool writes (which format, under which name)
 * and searches the encoder's quality for a file-size target. Pure: the encoder is passed in, so
 * everything here runs in Node, a worker or the page. Built on `@/engines/image-canvas`.
 */

import { ENCODE_INFO, type EncodeType, type ImageFormat, type Size } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { s } from './strings';

/** What a tool's "Save as" choice can be: keep each file's own format, or one for all. */
export type OutputChoice = 'same' | 'jpeg' | 'png' | 'webp' | 'avif';

const TYPE_OF_CHOICE: Readonly<Record<Exclude<OutputChoice, 'same'>, EncodeType>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

/**
 * The format to write a source in when the person asked to keep it. JPEG, PNG, WebP and AVIF stay
 * as they are where this browser writes them; WebP and AVIF fall back to PNG (lossless, keeps
 * transparency) where it does not; every other source (GIF, BMP, HEIC, TIFF, ICO, unknown) becomes
 * PNG, because the canvas cannot write those.
 */
export function keepFormatType(
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): EncodeType {
  const same: EncodeType | null =
    source === 'jpeg'
      ? 'image/jpeg'
      : source === 'png'
        ? 'image/png'
        : source === 'webp'
          ? 'image/webp'
          : source === 'avif'
            ? 'image/avif'
            : null;
  if (same && (same === 'image/jpeg' || same === 'image/png' || writable.includes(same))) {
    return same;
  }
  return 'image/png';
}

/** Photo formats no browser's canvas writes; their nearest everyday equivalent is JPEG. */
const PHOTO_ONLY_READ: ReadonlySet<ImageFormat> = new Set(['heic', 'tiff', 'jxl']);

/**
 * "Same as original" for a tool that makes files smaller: the source's own format where this
 * browser writes it, otherwise the nearest it can. HEIC, TIFF and JPEG XL photos become JPEG,
 * which no compressor should turn into a lossless PNG many times larger. WebP and AVIF keep their
 * transparency: AVIF becomes WebP where that is written, and either becomes PNG where it is not.
 * GIF, BMP, ICO, SVG and anything unrecognised become PNG, which keeps every pixel.
 */
export function nearestFormatType(
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): EncodeType {
  if (source !== null && PHOTO_ONLY_READ.has(source)) return 'image/jpeg';
  if (source === 'avif' && !writable.includes('image/avif') && writable.includes('image/webp')) {
    return 'image/webp';
  }
  return keepFormatType(source, writable);
}

/**
 * The type to encode one file as. A named format is checked against what this browser writes
 * (`writable`, from `supportedEncodeTypes()`), so a batch fails at its first file with a message
 * rather than after decoding it.
 */
export function resolveOutputType(
  choice: OutputChoice,
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): EncodeType {
  if (choice === 'same') return keepFormatType(source, writable);
  const type = TYPE_OF_CHOICE[choice];
  if (!writable.includes(type)) {
    throw new ToolError(s.cannotWrite(ENCODE_INFO[type].label), { detail: s.cannotWriteDetail });
  }
  return type;
}

/**
 * "Beach.HEIC" as PNG -> "Beach.png"; with suffix "-min", "Beach-min.png". A blank name becomes
 * "image". The suffix lets a download sit next to its original without replacing it.
 */
export function outputName(inputName: string, type: EncodeType, suffix = ''): string {
  const name = inputName.trim() || 'image';
  return `${baseName(name)}${suffix}.${ENCODE_INFO[type].extension}`;
}

/** Scales a size down so its longest side is at most `maxSide` (0: no cap). Never enlarges. */
export function capLongestSide(size: Size, maxSide: number): Size {
  const longest = Math.max(size.width, size.height);
  if (!(maxSide > 0) || longest <= maxSide) return { width: size.width, height: size.height };
  const factor = maxSide / longest;
  return {
    width: Math.max(1, Math.round(size.width * factor)),
    height: Math.max(1, Math.round(size.height * factor)),
  };
}

export type SizeSearch = {
  /** The file at the chosen quality. */
  blob: Blob;
  /** 1 to 100. */
  quality: number;
  /** How many encodes the search took. */
  attempts: number;
};

/**
 * The highest encoder quality (1 to 100) whose output is at most `maxBytes`, by bisection: at most
 * nine encodes. Assumes size rises with quality, which holds for JPEG, WebP and AVIF in practice;
 * where an encoder is not monotonic the result still fits, it may just not be the very best.
 * Throws a `ToolError` naming the smallest size reached when even quality 1 is too large.
 */
export async function searchQualityForBytes(
  encode: (quality: number) => Promise<Blob>,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<SizeSearch> {
  if (!(Number.isFinite(maxBytes) && maxBytes >= 1)) throw new ToolError(s.badTarget);
  let attempts = 0;
  const run = async (quality: number) => {
    signal?.throwIfAborted();
    attempts += 1;
    return encode(quality);
  };

  const top = await run(100);
  if (top.size <= maxBytes) return { blob: top, quality: 100, attempts };
  const bottom = await run(1);
  if (bottom.size > maxBytes) {
    throw new ToolError(s.targetTooSmall(bottom.size, maxBytes), { detail: s.targetTooSmallHelp });
  }

  // Invariant: `low` fits, `high` does not.
  let low = 1;
  let best = bottom;
  let high = 100;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    const blob = await run(middle);
    if (blob.size <= maxBytes) {
      low = middle;
      best = blob;
    } else {
      high = middle;
    }
  }
  return { blob: best, quality: low, attempts };
}
