import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { sniffImageType, type ImageFormat, type SniffResult } from './sniff';
import { s } from './strings';

/** How much of a file is read to recognise it (enough for a GIF's second frame in most files). */
export const SNIFF_BYTES = 1024 * 1024;

export type DecodedImage = {
  /** Upright (EXIF orientation applied). Call `close()` when done with it. */
  bitmap: ImageBitmap;
  width: number;
  height: number;
  /** What the bytes are, whatever the file's name or declared type says. Null if unrecognised. */
  format: ImageFormat | null;
  /** Only the first frame of an animated file is decoded. */
  animated: boolean;
  /**
   * The picture's real size, upright, when the browser handed back fewer pixels than the file
   * holds (Chrome on Android decodes very large photos at a reduced scale). Null otherwise. Only
   * returned with `allowReduced`; without it such a decode is refused.
   */
  reducedFrom: { width: number; height: number } | null;
  close: () => void;
};

export type DecodeOptions = {
  /** Most pixels (width × height) to accept. Default: what this browser's canvas can hold. */
  maxPixels?: number;
  signal?: AbortSignal;
  /**
   * Accept a decode smaller than the file (see `reducedFrom`). Default false: such a picture is
   * refused with a message, so no result is silently smaller than the original. Pass true only
   * where the person is told the size that will be used, or where no output depends on it.
   */
  allowReduced?: boolean;
};

/** The browser pieces decoding needs, injectable so the decision logic can be tested in Node. */
export type DecodeEnv = {
  bitmap: (blob: Blob) => Promise<ImageBitmap>;
  /** Decodes through an <img> element, or null where there is no document (a worker). */
  viaElement: ((blob: Blob) => Promise<ImageBitmap>) | null;
  /** Decodes HEIC/HEIF via self-hosted libheif when the browser cannot decode it natively. */
  viaHeif?: (
    blob: Blob,
    options: { maxPixels: number; signal?: AbortSignal },
  ) => Promise<ImageBitmap>;
  maxPixels: () => number;
};

export const FORMAT_LABEL: Readonly<Record<ImageFormat, string>> = {
  jpeg: s.jpeg,
  png: s.png,
  gif: s.gif,
  webp: s.webp,
  avif: s.avif,
  heic: s.heic,
  tiff: s.tiff,
  bmp: s.bmp,
  ico: s.ico,
  svg: s.svg,
  jxl: s.jxl,
};

/** Formats every current browser decodes; a failure on one of these means a damaged file. */
const UNIVERSAL: ReadonlySet<ImageFormat> = new Set(['jpeg', 'png', 'gif', 'webp', 'bmp', 'ico']);

/** Formats whose header size is exactly what a full decode gives (unlike an icon's first entry). */
const EXACT_HEADER_SIZE: ReadonlySet<ImageFormat> = new Set(['jpeg', 'png', 'webp']);

/**
 * The file's real size, turned to match the decoded picture (EXIF rotation swaps the sides), when
 * the browser decoded fewer pixels than the header declares. Null when it decoded them all, or
 * when the header cannot be trusted to say.
 */
export function reducedSize(
  sniffed: SniffResult | null,
  decoded: { width: number; height: number },
): { width: number; height: number } | null {
  if (!sniffed || !EXACT_HEADER_SIZE.has(sniffed.format)) return null;
  const { width, height } = sniffed;
  if (!(width && height) || decoded.width * decoded.height >= width * height) return null;
  const turned = decoded.width > decoded.height !== width > height && width !== height;
  return turned ? { width: height, height: width } : { width, height };
}

/**
 * Throws when a result of `target` size would need more pixels than this device decoded from a
 * picture it opened at a reduced size (see `reducedFrom`), naming the largest size that works
 * here. A target within what was decoded loses nothing, so it passes.
 */
export function assertDecodedCovers(
  image: Pick<DecodedImage, 'width' | 'height' | 'reducedFrom'>,
  target: { width: number; height: number },
): void {
  const full = image.reducedFrom;
  if (!full) return;
  if (target.width <= image.width && target.height <= image.height) return;
  throw new ToolError(s.openedSmaller(full.width, full.height, image.width, image.height), {
    detail: s.openedSmallerChoose(image.width, image.height),
  });
}

export function tooManyPixels(width: number, height: number, maxPixels: number): ToolError {
  return new ToolError(s.tooManyPixels(width, height), {
    detail: s.pixelLimit(formatNumber(maxPixels / 1e6, 1)),
  });
}

export async function sniffBlob(blob: Blob): Promise<SniffResult | null> {
  const head = new Uint8Array(await blob.slice(0, SNIFF_BYTES).arrayBuffer());
  return sniffImageType(head);
}

export async function decodeWith(
  blob: Blob,
  options: DecodeOptions,
  env: DecodeEnv,
): Promise<DecodedImage> {
  const sniffed = await sniffBlob(blob);
  options.signal?.throwIfAborted();
  const maxPixels = options.maxPixels ?? env.maxPixels();
  // Refuse a huge picture from its header, before the browser spends the memory decoding it.
  if (sniffed?.width && sniffed.height && sniffed.width * sniffed.height > maxPixels) {
    throw tooManyPixels(sniffed.width, sniffed.height, maxPixels);
  }

  let bitmap: ImageBitmap | null = null;
  let firstError: unknown;
  try {
    bitmap = await env.bitmap(blob);
  } catch (error) {
    firstError = error;
  }
  if (!bitmap && env.viaElement && !(sniffed?.format === 'heic' && env.viaHeif)) {
    try {
      // An <img> trusts the declared type (an SVG with none does not render), so state the real one.
      const typed =
        sniffed && blob.type !== sniffed.mime ? new Blob([blob], { type: sniffed.mime }) : blob;
      bitmap = await env.viaElement(typed);
    } catch {
      // The first error is the more telling one.
    }
  }
  if (
    (!bitmap || !(bitmap.width > 0 && bitmap.height > 0)) &&
    sniffed?.format === 'heic' &&
    env.viaHeif
  ) {
    bitmap?.close();
    bitmap = null;
    bitmap = await env.viaHeif(blob, { maxPixels, signal: options.signal });
  }
  if (!bitmap || !(bitmap.width > 0 && bitmap.height > 0)) {
    bitmap?.close();
    const format = sniffed?.format;
    if (!format) {
      throw new ToolError(s.notAnImage, { detail: s.notAnImageDetail, cause: firstError });
    }
    if (UNIVERSAL.has(format)) {
      throw new ToolError(s.damaged(FORMAT_LABEL[format]), { cause: firstError });
    }
    throw new ToolError(s.cannotOpen(FORMAT_LABEL[format]), {
      detail: s.cannotOpenDetail,
      cause: firstError,
    });
  }
  const { width, height } = bitmap;
  if (width * height > maxPixels) {
    bitmap.close();
    throw tooManyPixels(width, height, maxPixels);
  }
  if (options.signal?.aborted) {
    bitmap.close();
    options.signal.throwIfAborted();
  }
  const reducedFrom = reducedSize(sniffed, bitmap);
  if (reducedFrom && !options.allowReduced) {
    bitmap.close();
    throw new ToolError(s.openedSmaller(reducedFrom.width, reducedFrom.height, width, height), {
      detail: s.openedSmallerDetail,
    });
  }
  const decoded = bitmap;
  return {
    bitmap: decoded,
    width,
    height,
    format: sniffed?.format ?? null,
    animated: sniffed?.animated ?? false,
    reducedFrom,
    close: () => decoded.close(),
  };
}
