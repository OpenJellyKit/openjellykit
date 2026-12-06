import {
  intrinsicSize,
  isSvgRoot,
  needsNamespace,
  parseViewBox,
  readRootTag,
  setRootAttributes,
  SVG_NAMESPACE,
  attributeOf,
  type IntrinsicSize,
} from '@/engines/svg-document';
import type { EncodeType } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { replaceExtension } from '@/lib/files';
import type { Options } from './options';
import { s } from './strings';

/**
 * iOS Safari hands back a blank canvas beyond about 16.7 million pixels, with
 * no error, so this tool keeps every output within what all browsers draw.
 */
export const MAX_SIDE = 16_384;
export const MAX_PIXELS = 4096 * 4096;

export type Format = { mime: string; extension: string };

const FORMATS: Record<Options['format'], Format> = {
  png: { mime: 'image/png', extension: 'png' },
  jpeg: { mime: 'image/jpeg', extension: 'jpg' },
  webp: { mime: 'image/webp', extension: 'webp' },
};

/** The format each choice writes, for offering only what this browser can write. */
export const TYPE_OF: Readonly<Record<Options['format'], EncodeType>> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/** PNG, which keeps a drawing's transparency, stays the starting choice. */
export const PREFERRED: readonly Options['format'][] = ['png'];

export function formatOf(options: Pick<Options, 'format'>): Format {
  return FORMATS[options.format];
}

/** The output size in whole pixels; the side not chosen keeps the drawing's proportions. */
export function targetSize(
  intrinsic: Pick<IntrinsicSize, 'width' | 'height'>,
  options: Pick<Options, 'size' | 'scale' | 'width' | 'height'>,
): { width: number; height: number } {
  const ratio = intrinsic.width / intrinsic.height;
  let width: number;
  let height: number;
  if (options.size === 'width') {
    width = options.width;
    height = options.width / ratio;
  } else if (options.size === 'height') {
    height = options.height;
    width = options.height * ratio;
  } else {
    width = intrinsic.width * options.scale;
    height = intrinsic.height * options.scale;
  }
  const size = { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  if (size.width > MAX_SIDE || size.height > MAX_SIDE || size.width * size.height > MAX_PIXELS) {
    throw new ToolError(s.tooLarge(size.width, size.height), {
      detail: s.tooLargeDetail(MAX_SIDE, MAX_PIXELS / 1_000_000),
    });
  }
  return size;
}

/** A number for an attribute: no exponent, no needless decimals. */
function attributeNumber(value: number): string {
  return String(Math.round(value * 10_000) / 10_000);
}

export type PreparedSvg = { markup: string; width: number; height: number };

/**
 * Sets the root's width and height to the output size, so every browser draws
 * the vector at that size instead of scaling a bitmap. A viewBox is added when
 * the file has no usable one, so that a new width and height scale the drawing
 * rather than crop it.
 */
export function prepareSvg(text: string, options: Options): PreparedSvg {
  const root = readRootTag(text);
  if (!isSvgRoot(root)) throw new ToolError(s.notSvg(root.name));
  const intrinsic = intrinsicSize(root);
  const size = targetSize(intrinsic, options);
  const changes: Record<string, string> = {
    width: String(size.width),
    height: String(size.height),
  };
  if (!parseViewBox(attributeOf(root, 'viewBox'))) {
    changes.viewBox = `0 0 ${attributeNumber(intrinsic.width)} ${attributeNumber(intrinsic.height)}`;
  }
  if (needsNamespace(root)) changes.xmlns = SVG_NAMESPACE;
  return { markup: setRootAttributes(text, root, changes), ...size };
}

/** The size the file describes itself at, for the queue. */
export function describeSize(text: string): string {
  const size = intrinsicSize(readRootTag(text));
  return s.dimensions(formatNumber(size.width, 2), formatNumber(size.height, 2));
}

/** The fill behind the drawing, or undefined to keep transparency. */
export function backgroundOf(
  options: Pick<Options, 'background' | 'color' | 'format'>,
): string | undefined {
  if (options.background === 'color') return options.color;
  if (options.background === 'white' || options.format === 'jpeg') return '#ffffff';
  return undefined;
}

export function encoderQuality(options: Pick<Options, 'format' | 'quality'>): number | undefined {
  return options.format === 'png' ? undefined : Math.min(1, Math.max(0.01, options.quality / 100));
}

export function outputName(name: string, options: Pick<Options, 'format'>): string {
  return replaceExtension(name || 'drawing.svg', formatOf(options).extension);
}
