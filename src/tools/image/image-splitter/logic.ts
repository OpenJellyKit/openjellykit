import { ENCODE_INFO, type EncodeType, type ImageFormat } from '@/engines/image-canvas';
import { planTiles, type Rect, type Size } from '@/engines/image-layout';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The tiles, row by row from the top left. */
export function tilesFor(size: Size, options: Pick<Options, 'rows' | 'columns'>): Rect[] {
  return planTiles(size, options.rows, options.columns);
}

/** JPEG and WebP tiles are saved at this quality: high, so one more save costs little. */
export const QUALITY = 92;

/** The tiles' format: the chosen one, or the image's own when this browser writes it, else PNG. */
export function tileType(
  choice: Options['format'],
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): EncodeType {
  if (choice === 'png') return 'image/png';
  if (choice === 'jpeg') return 'image/jpeg';
  const own = source === 'jpeg' || source === 'webp' || source === 'avif' ? `image/${source}` : '';
  return writable.find((type) => type === own) ?? 'image/png';
}

/**
 * "beach.jpg", tile 1 of 12 -> "beach-01.jpg". Numbered row by row from the top left, padded so
 * the files sort in posting order.
 */
export function tileName(
  inputName: string,
  index: number,
  count: number,
  type: EncodeType,
): string {
  const stem = baseName(inputName.trim()) || code`image`;
  const number = String(index + 1).padStart(Math.max(2, String(count).length), '0');
  return code`${stem}-${number}.${ENCODE_INFO[type].extension}`;
}

/** The two carousel slide sizes, in pixels: 4:5 portrait and square. */
export const SLIDE_SIZES = {
  portrait: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
} as const satisfies Record<Options['slideSize'], Size>;

export const MAX_SLIDES = 20;

/** The number of slides whose strip is closest in shape to the picture: the least cropping. */
export function autoSlideCount(size: Size, slide: Size): number {
  const count = Math.round(size.width / size.height / (slide.width / slide.height));
  return Math.min(MAX_SLIDES, Math.max(1, Number.isFinite(count) ? count : 1));
}

export type SlidePlan = {
  count: number;
  slide: Size;
  /**
   * Where the whole picture lands on the strip of all slides side by side (`count × slide.width`
   * wide), in slide pixels. Not rounded: each slide draws the picture at this place shifted left by
   * its own offset, so neighbouring slides sample the picture identically across the cut.
   */
  draw: Rect;
  /** Each cut between slides, as an x position in the picture's own pixels. */
  seams: number[];
  /** The part of the picture that appears on the slides, in its own pixels. */
  kept: Rect;
};

export type SlideOptions = Pick<Options, 'slideSize' | 'count' | 'slides' | 'fit'>;

/** How a picture is laid across equal carousel slides, cropped to fill them or fitted inside. */
export function planSlides(size: Size, options: SlideOptions): SlidePlan {
  if (!(size.width >= 1 && size.height >= 1)) throw new ToolError(s.emptyImage);
  const slide = SLIDE_SIZES[options.slideSize];
  const count =
    options.count === 'auto'
      ? autoSlideCount(size, slide)
      : Math.min(MAX_SLIDES, Math.max(1, Math.round(options.slides) || 1));
  const stripWidth = count * slide.width;
  const fill = options.fit === 'crop' ? Math.max : Math.min;
  const scale = fill(stripWidth / size.width, slide.height / size.height);
  const width = size.width * scale;
  const height = size.height * scale;
  const draw = { x: (stripWidth - width) / 2, y: (slide.height - height) / 2, width, height };
  const seams = Array.from(
    { length: count - 1 },
    (_, k) => ((k + 1) * slide.width - draw.x) / scale,
  );
  const left = Math.max(0, -draw.x / scale);
  const top = Math.max(0, -draw.y / scale);
  const kept = {
    x: left,
    y: top,
    width: Math.min(size.width, (stripWidth - draw.x) / scale) - left,
    height: Math.min(size.height, (slide.height - draw.y) / scale) - top,
  };
  return { count, slide, draw, seams, kept };
}

/** The longest side of the seam guide, in pixels: enough to judge the cuts, small to save. */
export const GUIDE_MAX_SIDE = 1600;

export type GuideLayout = Size & {
  /** The strip of slides on the guide. */
  strip: Rect;
  /** The whole picture on the guide; what lies outside the strip is cropped away. */
  picture: Rect;
  /** The x of each cut on the guide. */
  seams: number[];
};

/**
 * The seam guide: the whole picture and the strip of slides together, scaled down, so the cuts
 * and anything cropped away can be seen at once.
 */
export function guideLayout(plan: SlidePlan, maxSide = GUIDE_MAX_SIDE): GuideLayout {
  const stripWidth = plan.count * plan.slide.width;
  const left = Math.min(0, plan.draw.x);
  const top = Math.min(0, plan.draw.y);
  const right = Math.max(stripWidth, plan.draw.x + plan.draw.width);
  const bottom = Math.max(plan.slide.height, plan.draw.y + plan.draw.height);
  const factor = Math.min(1, maxSide / Math.max(right - left, bottom - top));
  const place = (x: number, y: number, width: number, height: number): Rect => ({
    x: (x - left) * factor,
    y: (y - top) * factor,
    width: width * factor,
    height: height * factor,
  });
  return {
    width: Math.max(1, Math.round((right - left) * factor)),
    height: Math.max(1, Math.round((bottom - top) * factor)),
    strip: place(0, 0, stripWidth, plan.slide.height),
    picture: place(plan.draw.x, plan.draw.y, plan.draw.width, plan.draw.height),
    seams: Array.from(
      { length: plan.count - 1 },
      (_, k) => ((k + 1) * plan.slide.width - left) * factor,
    ),
  };
}

/** "beach.jpg" -> "beach-seams.jpg": sorts after the numbered slides. */
export function guideName(inputName: string): string {
  const stem = baseName(inputName.trim()) || code`image`;
  return code`${stem}-seams.jpg`;
}
