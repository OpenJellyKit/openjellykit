import {
  ENCODE_INFO,
  FORMAT_LABEL,
  MIME_OF,
  type EncodeType,
  type ImageFormat,
  type Size,
} from '@/engines/image-canvas';
import {
  capLongestSide,
  nearestFormatType,
  outputName,
  resolveOutputType,
} from '@/engines/image-output';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** A picture to compress: its size and, where recognised, its format. */
export type Source = Size & { format?: ImageFormat | null };

/** The type one file is written as: "Same as original" keeps the nearest format this browser writes. */
export function outputType(
  choice: Options['format'],
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): EncodeType {
  return choice === 'same'
    ? nearestFormatType(source, writable)
    : resolveOutputType(choice, source, writable);
}

/** Formats a browser may write, unlike HEIC or GIF, which none does. */
const SOMETIMES_WRITTEN: ReadonlySet<ImageFormat> = new Set(['webp', 'avif']);

/**
 * What the queue says when "Same as original" cannot keep a file's format: which format it gets
 * instead, and why. Nothing when the format is kept or the file is not recognised.
 */
export function sameFormatNote(
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): string | undefined {
  if (source === null) return undefined;
  const type = nearestFormatType(source, writable);
  if (type === MIME_OF[source]) return undefined;
  const from = FORMAT_LABEL[source];
  const to = ENCODE_INFO[type].label;
  return SOMETIMES_WRITTEN.has(source)
    ? s.sameBecomesHere(from, to)
    : s.sameBecomesEverywhere(from, to);
}

export type CompressionPlan = {
  type: EncodeType;
  /** Output size: the source with its longest side capped. */
  size: Size;
  /** Fill under transparent pixels: only for JPEG, which has no alpha. */
  background?: string;
} & ({ aim: 'quality'; quality: number } | { aim: 'size'; maxBytes: number });

/**
 * What to do with one image: its output type and size, and either a fixed quality or a byte
 * budget to search under. `writable` is what this browser's canvas really writes.
 */
export function planCompression(
  source: Source,
  options: Options,
  writable: readonly EncodeType[],
): CompressionPlan {
  if (options.aim === 'size' && options.format === 'png') {
    throw new ToolError(s.pngHasNoTarget, { detail: s.pngHasNoTargetHelp });
  }
  const type = outputType(options.format, source.format ?? null, writable);
  if (options.aim === 'size' && type === 'image/png') {
    throw new ToolError(s.pngHasNoTarget, { detail: s.pngHasNoTargetHelp });
  }
  const base = {
    type,
    size: capLongestSide(source, options.maxSide),
    background: type === 'image/jpeg' ? options.background : undefined,
  };
  if (options.aim === 'size') {
    return { ...base, aim: 'size', maxBytes: Math.round(options.targetKb * 1024) };
  }
  return { ...base, aim: 'quality', quality: options.quality };
}

/** "holiday.jpg" -> "holiday-min.jpg", so a download never replaces the original. */
export function compressedName(inputName: string, type: EncodeType): string {
  return outputName(inputName, type, '-min');
}

/** The note shown beside each file in the queue. */
export function describeSource(size: Size, animated: boolean, note?: string): string {
  const line = animated
    ? s.animated(size.width, size.height)
    : s.dimensions(size.width, size.height);
  return note ? s.withNote(line, note) : line;
}
