import { ENCODE_INFO, type EncodeType, type ImageFormat } from '@/engines/image-canvas';
import {
  anchorOf,
  layoutText,
  placeBlock,
  rotatedBounds,
  tileCenters,
  type Measure,
  type Point,
  type Size,
  type TextBlock,
  type TextStyle,
} from '@/engines/image-text-layer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const LINE_HEIGHT = 1.2;
/** Outline width as a share of the text size: enough to separate it from any background. */
const OUTLINE_SHARE = 0.06;

const pct = (value: number, of: number) =>
  (of * (Number.isFinite(value) ? Math.max(0, value) : 0)) / 100;

function marginFor(image: Size, options: Options): number {
  return options.placement === 'tile'
    ? 0
    : pct(options.margin, Math.min(image.width, image.height));
}

/** The watermark text laid out for one image: its height is `size`% of the image width. */
export function textStamp(image: Size, options: Options, measure: Measure): TextBlock {
  const fontSize = Math.max(1, Math.round(pct(options.size, image.width)));
  const maxWidth = Math.max(fontSize, image.width - 2 * marginFor(image, options));
  const block = layoutText(options.text.trim(), maxWidth, fontSize, LINE_HEIGHT, measure);
  if (block.lines.length === 0) throw new ToolError(s.noText);
  return block;
}

/** The logo's drawn size for one image: `size`% of the image width, in the logo's proportions. */
export function logoStamp(image: Size, logo: Size, options: Pick<Options, 'size'>): Size {
  const width = Math.max(1, pct(options.size, image.width));
  return { width, height: Math.max(1, (width * logo.height) / logo.width) };
}

/**
 * Centres for the stamp on one image. A single stamp is placed by its turned bounding box, so it
 * stays inside the margin at any angle; a tiled one repeats over the whole picture.
 */
export function stampCenters(image: Size, stamp: Size, options: Options): Point[] {
  if (options.placement === 'tile') {
    const gap = pct(options.gap, Math.min(image.width, image.height));
    return tileCenters(image, stamp, gap, options.rotation);
  }
  const bounds = rotatedBounds(stamp, options.rotation);
  const corner = placeBlock(image, bounds, anchorOf(options.placement), marginFor(image, options));
  return [{ x: corner.x + bounds.width / 2, y: corner.y + bounds.height / 2 }];
}

export function textStampStyle(options: Options, fontSize: number): TextStyle {
  return {
    family: options.font,
    bold: options.bold,
    color: options.color,
    outline: options.outline
      ? { width: fontSize * OUTLINE_SHARE, color: options.outlineColor }
      : undefined,
  };
}

/** The format to write: the original's when it is one every browser can write, else PNG. */
export function outputType(source: ImageFormat | null, choice: Options['format']): EncodeType {
  if (choice === 'png') return 'image/png';
  if (choice === 'jpeg') return 'image/jpeg';
  if (choice === 'webp') return 'image/webp';
  if (source === 'jpeg') return 'image/jpeg';
  if (source === 'webp') return 'image/webp';
  return 'image/png';
}

/**
 * What to write instead when `type` cannot be written by this browser (Safari has no WebP encoder).
 * Only "same as original" may change format; an explicit choice reports the failure instead.
 */
export function sameFormatFallback(type: EncodeType, choice: Options['format']): EncodeType | null {
  return choice === 'same' && type === 'image/webp' ? 'image/png' : null;
}

/** "holiday.heic" saved as JPEG → "holiday-watermarked.jpg". */
export function outputName(name: string, type: EncodeType): string {
  const stem = baseName(name) || code`image`;
  return code`${stem}-watermarked.${ENCODE_INFO[type].extension}`;
}
