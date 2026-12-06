import { fitScale } from '@/engines/image-canvas';
import { fitText, rotatedBounds, type FittedBlock, type Measure } from '@/engines/image-text-layer';
import { code } from '@/lib/strings';
import type { Options } from './options';

export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

export const FILE_NAME = code`instant-photo`;

/**
 * Classic instant-film proportions, as shares of the photo's shorter side: a narrow, equal border
 * on three edges and a bottom edge five times as wide. A square photo gives a card of about
 * 0.82 : 1, the shape of the familiar prints.
 */
export const BORDER = { side: 0.06, top: 0.06, bottom: 0.3 } as const;

/** Caption line height, as a multiple of the font size. */
export const CAPTION_LINE_HEIGHT = 1.15;

/** The part of the photo that is shown: a centred square, or all of it. */
export function cropFor(source: Size, shape: Options['shape']): Rect {
  if (shape !== 'square') return { x: 0, y: 0, width: source.width, height: source.height };
  const side = Math.min(source.width, source.height);
  return {
    x: Math.floor((source.width - side) / 2),
    y: Math.floor((source.height - side) / 2),
    width: side,
    height: side,
  };
}

export type InstantPlan = Size & {
  /** 1 when the photo keeps every pixel of the crop. */
  scale: number;
  /** What part of the source to draw. */
  crop: Rect;
  /** The card, in output pixels: its centre, its unturned size and its clockwise tilt. */
  card: { centerX: number; centerY: number; width: number; height: number; tilt: number };
  /** Where the photo and the caption go, relative to the card's top-left corner. */
  photo: Rect;
  caption: Rect;
  shadow: { blur: number; offsetY: number } | null;
};

/** Lays out the card, its tilt and its shadow, scaled down as a whole when the canvas needs it. */
export function planInstant(
  source: Size,
  options: Pick<Options, 'shape' | 'tilt' | 'shadow'>,
  maxPixels: number,
): InstantPlan {
  const crop = cropFor(source, options.shape);
  const unit = Math.min(crop.width, crop.height);
  const side = unit * BORDER.side;
  const top = unit * BORDER.top;
  const bottom = unit * BORDER.bottom;
  const card = { width: crop.width + 2 * side, height: crop.height + top + bottom };
  const tilt = Number.isFinite(options.tilt) ? Math.min(10, Math.max(-10, options.tilt)) : 0;
  const blur = options.shadow ? card.width * 0.025 : 0;
  const offsetY = options.shadow ? card.width * 0.012 : 0;
  const bounds = rotatedBounds(card, tilt);
  // Room for the shadow to fall without being cut off by the edge of the picture.
  const margin = options.shadow ? blur * 2 + offsetY : 0;
  const full = { width: bounds.width + 2 * margin, height: bounds.height + 2 * margin };
  const scale = fitScale(full, maxPixels);
  const width = Math.max(1, Math.round(full.width * scale));
  const height = Math.max(1, Math.round(full.height * scale));
  const band = bottom * scale;
  return {
    width,
    height,
    scale,
    crop,
    card: {
      centerX: width / 2,
      centerY: height / 2,
      width: card.width * scale,
      height: card.height * scale,
      tilt,
    },
    photo: {
      x: side * scale,
      y: top * scale,
      width: crop.width * scale,
      height: crop.height * scale,
    },
    caption: {
      x: side * scale,
      y: (top + crop.height) * scale + band * 0.14,
      width: crop.width * scale,
      height: band * 0.72,
    },
    shadow: options.shadow ? { blur: blur * scale, offsetY: offsetY * scale } : null,
  };
}

export type CaptionLayout = FittedBlock & { x: number; y: number };

/**
 * The caption, wrapped and sized to fill the bottom edge without crowding it: as large as fits,
 * but no taller than 45% of the band, and centred in its box. Blank text gives null.
 */
export function layoutCaption(text: string, box: Rect, measure: Measure): CaptionLayout | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const maxSize = Math.max(1, Math.floor(box.height * 0.62));
  const minSize = Math.max(1, Math.min(maxSize, Math.floor(box.height * 0.18)));
  const block = fitText(
    trimmed,
    { width: box.width, height: box.height },
    { minSize, maxSize, lineHeight: CAPTION_LINE_HEIGHT },
    measure,
  );
  return {
    ...block,
    x: box.x,
    y: box.y + Math.max(0, (box.height - block.height) / 2),
  };
}
