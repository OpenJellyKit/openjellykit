import type { EncodeType } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { fitRect } from '@/engines/image-layout';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import { s } from './strings';

export type Size = { width: number; height: number };
export type ResizeMode = 'fit' | 'exact' | 'percent';
export type OutputFormat = 'same' | 'jpeg' | 'png' | 'webp';
/** How exact mode brings a picture of another shape to the size: distort, crop, or add borders. */
export type ShapeFit = 'stretch' | 'fill' | 'pad';
export type Rect = { x: number; y: number; width: number; height: number };

export type ResizeOptions = {
  mode: ResizeMode;
  /** Target or maximum width in pixels. 0 means "no limit" in fit mode. */
  width: number;
  height: number;
  percent: number;
  allowUpscale: boolean;
  format: OutputFormat;
  /** 1 to 100. Used for JPEG and WebP. */
  quality: number;
};

const MAX_SIDE = 16_384;

function check(size: Size): Size {
  const width = Math.max(1, Math.round(size.width));
  const height = Math.max(1, Math.round(size.height));
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new ToolError(s.thatSizeIsTooLarge, {
      detail: s.imagesCanBeAt(MAX_SIDE.toLocaleString('en-US')),
    });
  }
  return { width, height };
}

/** The output dimensions for a source image under the given options. */
export function targetSize(source: Size, options: ResizeOptions): Size {
  if (!(source.width > 0 && source.height > 0)) throw new ToolError(s.thatImageHasNoPixels);

  switch (options.mode) {
    case 'percent': {
      if (!(options.percent > 0)) throw new ToolError(s.enterAPercentageGreaterThan);
      const factor = options.percent / 100;
      return check({ width: source.width * factor, height: source.height * factor });
    }
    case 'exact': {
      if (!(options.width > 0 && options.height > 0)) {
        throw new ToolError(s.enterBothAWidth, {
          detail: s.useFitWithinIf,
        });
      }
      return check({ width: options.width, height: options.height });
    }
    case 'fit': {
      const maxWidth = options.width > 0 ? options.width : Number.POSITIVE_INFINITY;
      const maxHeight = options.height > 0 ? options.height : Number.POSITIVE_INFINITY;
      if (!Number.isFinite(maxWidth) && !Number.isFinite(maxHeight)) {
        throw new ToolError(s.enterAMaximumWidth);
      }
      let factor = Math.min(maxWidth / source.width, maxHeight / source.height);
      if (!options.allowUpscale) factor = Math.min(1, factor);
      return check({ width: source.width * factor, height: source.height * factor });
    }
  }
}

const SAVEABLE: Record<string, { mime: EncodeType; extension: string }> = {
  'image/jpeg': { mime: 'image/jpeg', extension: 'jpg' },
  'image/png': { mime: 'image/png', extension: 'png' },
  'image/webp': { mime: 'image/webp', extension: 'webp' },
};
const PNG = SAVEABLE['image/png'] as { mime: EncodeType; extension: string };
const JPEG = SAVEABLE['image/jpeg'] as { mime: EncodeType; extension: string };

/** The format each choice writes ("Same as original" is not one), for narrowing the choice. */
export const TYPE_OF: Readonly<Record<OutputFormat, EncodeType | null>> = {
  same: null,
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** "Same as original" stays the starting choice in every browser. */
export const PREFERRED: readonly OutputFormat[] = ['same'];

/**
 * Where a source picture is drawn on an output of exactly `target` pixels: which part of the
 * source (`from`) goes to which part of the output (`to`). Stretch maps all onto all. Fill scales
 * to cover and takes the centred part of the source with the output's proportions. Pad scales to
 * fit inside and centres the picture, leaving equal borders. Every rectangle is in whole pixels,
 * and `to` never leaves the output, so the output is exactly the size asked with no seams.
 */
export function placement(source: Size, target: Size, fit: ShapeFit): { from: Rect; to: Rect } {
  if (!(source.width > 0 && source.height > 0)) throw new ToolError(s.thatImageHasNoPixels);
  const all: Rect = { x: 0, y: 0, width: target.width, height: target.height };
  const whole: Rect = { x: 0, y: 0, width: source.width, height: source.height };
  // Cross products keep the shape comparison exact in integers.
  const sourceWider = source.width * target.height > source.height * target.width;
  const sourceTaller = source.width * target.height < source.height * target.width;
  if (fit === 'stretch' || (!sourceWider && !sourceTaller)) return { from: whole, to: all };

  if (fit === 'fill') {
    if (sourceWider) {
      const width = clamp(Math.round((source.height * target.width) / target.height), source.width);
      const x = Math.floor((source.width - width) / 2);
      return { from: { x, y: 0, width, height: source.height }, to: all };
    }
    const height = clamp(Math.round((source.width * target.height) / target.width), source.height);
    const y = Math.floor((source.height - height) / 2);
    return { from: { x: 0, y, width: source.width, height }, to: all };
  }

  // Pad: the engine's whole-pixel fit, centred in the output.
  return { from: whole, to: fitRect(source, all) };
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(1, value));
}

/** The parts of a `target`-sized output not covered by `to`: the borders pad mode paints. */
export function borders(target: Size, to: Rect): Rect[] {
  const rects: Rect[] = [
    { x: 0, y: 0, width: target.width, height: to.y },
    { x: 0, y: to.y + to.height, width: target.width, height: target.height - to.y - to.height },
    { x: 0, y: to.y, width: to.x, height: to.height },
    { x: to.x + to.width, y: to.y, width: target.width - to.x - to.width, height: to.height },
  ];
  return rects.filter((r) => r.width > 0 && r.height > 0);
}

/**
 * What to paint under the picture, as a colour and the areas to cover, or null for none. JPEG
 * has no transparency, so the whole canvas is painted: the border colour when padding, white
 * otherwise. For other formats only pad mode paints, and only the borders, so transparent pixels
 * in the picture stay transparent; a transparent border paints nothing.
 */
export function background(
  mime: string,
  target: Size,
  to: Rect,
  options: { fit: ShapeFit; padColor: string; transparentPad: boolean },
): { color: string; rects: Rect[] } | null {
  const padding = options.fit === 'pad';
  if (mime === 'image/jpeg') {
    return {
      color: padding ? options.padColor : code`#ffffff`,
      rects: [{ x: 0, y: 0, width: target.width, height: target.height }],
    };
  }
  if (!padding || options.transparentPad) return null;
  const rects = borders(target, to);
  return rects.length > 0 ? { color: options.padColor, rects } : null;
}

/**
 * The MIME type and extension to save as. Inputs this tool cannot keep fall back to PNG. With
 * "Same as original", a format this browser cannot write (`writable`; Safari and WebP) becomes
 * JPEG, or PNG when `transparent()` says the picture has transparency.
 */
export function outputFormat(
  inputType: string,
  format: OutputFormat,
  writable: readonly EncodeType[] = ['image/jpeg', 'image/png', 'image/webp'],
  transparent: () => boolean = () => true,
): { mime: EncodeType; extension: string } {
  if (format !== 'same')
    return SAVEABLE[`image/${format}`] as { mime: EncodeType; extension: string };
  const kept = SAVEABLE[inputType.toLowerCase()];
  if (!kept) return PNG;
  if (writable.includes(kept.mime)) return kept;
  return transparent() ? PNG : JPEG;
}

/** "holiday.JPG" at 800x600 as webp -> "holiday-800x600.webp" */
export function outputName(inputName: string, size: Size, extension: string): string {
  return `${baseName(inputName) || 'image'}-${size.width}x${size.height}.${extension}`;
}

/** Canvas quality argument (0 to 1), or undefined for lossless formats. */
export function encoderQuality(mime: string, quality: number): number | undefined {
  if (mime === 'image/png') return undefined;
  return Math.min(100, Math.max(1, Math.round(quality))) / 100;
}
