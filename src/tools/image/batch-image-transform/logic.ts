import {
  ENCODE_INFO,
  ENCODE_TYPES,
  planRender,
  rotatedSize,
  type EncodeType,
  type ImageFormat,
  type RenderPlan,
  type Size,
} from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Quality used when "Same as input" re-saves a lossy format: high, so one more save costs little. */
export const KEEP_QUALITY = 92;
export const MAX_PADDING = 2000;

export type Rect = { x: number; y: number; width: number; height: number };

export type TransformPlan = RenderPlan & {
  /** The area at the chosen ratio, before padding: the cropped picture, or the extended canvas. */
  content: Size;
  padding: number;
  /** Where the picture's own pixels land on the output; everything else is border. */
  picture: Rect;
};

/** "16:9" -> [16, 9]; "original" -> null. */
export function parseRatio(ratio: string): [number, number] | null {
  const match = /^(\d+):(\d+)$/.exec(ratio);
  if (!match) return null;
  const w = Number(match[1]);
  const h = Number(match[2]);
  return w > 0 && h > 0 ? [w, h] : null;
}

/** The largest rectangle of proportions `ratio` that fits inside `size`, in whole pixels. */
export function largestWithRatio(size: Size, ratio: [number, number] | null): Size {
  if (!ratio) return { width: size.width, height: size.height };
  const [rw, rh] = ratio;
  // Compare cross products so the test is exact in integers.
  if (size.width * rh >= size.height * rw) {
    const width = Math.min(size.width, Math.max(1, Math.round((size.height * rw) / rh)));
    return { width, height: size.height };
  }
  const height = Math.min(size.height, Math.max(1, Math.round((size.width * rh) / rw)));
  return { width: size.width, height };
}

/**
 * The smallest rectangle of proportions `ratio` that holds all of `size`, in whole pixels: the
 * canvas a picture is padded out to so that nothing is cut. Never smaller than `size`.
 */
export function smallestWithRatio(size: Size, ratio: [number, number] | null): Size {
  if (!ratio) return { width: size.width, height: size.height };
  const [rw, rh] = ratio;
  if (size.width * rh >= size.height * rw) {
    const height = Math.max(size.height, Math.round((size.width * rh) / rw));
    return { width: size.width, height };
  }
  const width = Math.max(size.width, Math.round((size.height * rw) / rh));
  return { width, height: size.height };
}

export function paddingOf(options: Pick<Options, 'padding'>): number {
  const pad = options.padding;
  if (!Number.isInteger(pad) || pad < 0 || pad > MAX_PADDING) throw new ToolError(s.badPadding);
  return pad;
}

/**
 * The steps in the order the page lists them: rotate, then mirror the rotated picture, then crop
 * the centre to a ratio, then pad. The engine mirrors before rotating, so after a quarter turn
 * "left to right" on screen is "top to bottom" of the source.
 */
export function planTransform(source: Size, options: Options): TransformPlan {
  const angle = Number(options.rotate);
  const sideways = angle === 90 || angle === 270;
  const screenH = options.flip === 'horizontal' || options.flip === 'both';
  const screenV = options.flip === 'vertical' || options.flip === 'both';
  const turned = rotatedSize(source, angle);
  const whole = { width: Math.round(turned.width), height: Math.round(turned.height) };
  const padOut = options.ratioFit === 'pad';
  const ratio = parseRatio(padOut ? options.padRatio : options.ratio);
  const geometry = {
    rotate: angle,
    flipH: sideways ? screenV : screenH,
    flipV: sideways ? screenH : screenV,
  };
  const padding = paddingOf(options);

  if (ratio && padOut) {
    // Drawn at its own size; the canvas grows around it, offset by whole pixels so no edge blurs.
    const plan = planRender(source, geometry);
    const content = smallestWithRatio({ width: plan.width, height: plan.height }, ratio);
    const x = padding + Math.floor((content.width - plan.width) / 2);
    const y = padding + Math.floor((content.height - plan.height) / 2);
    const [a, b, c, d, e, f] = plan.matrix;
    return {
      width: content.width + 2 * padding,
      height: content.height + 2 * padding,
      matrix: [a, b, c, d, e + x, f + y],
      content,
      padding,
      picture: { x, y, width: plan.width, height: plan.height },
    };
  }

  const content = largestWithRatio(whole, ratio);
  const plan = planRender(source, {
    ...geometry,
    width: content.width,
    height: content.height,
    fit: 'cover',
  });
  const [a, b, c, d, e, f] = plan.matrix;
  return {
    width: plan.width + 2 * padding,
    height: plan.height + 2 * padding,
    matrix: [a, b, c, d, e + padding, f + padding],
    content: { width: plan.width, height: plan.height },
    padding,
    picture: { x: padding, y: padding, width: plan.width, height: plan.height },
  };
}

/** The format to write: the chosen one, or the input's own when this browser can write it. */
export function outputType(
  options: Pick<Options, 'format'>,
  input: ImageFormat | null,
  writable: readonly EncodeType[],
): EncodeType {
  if (options.format !== 'keep') return `image/${options.format}`;
  const type = ENCODE_TYPES.find((candidate) => candidate === `image/${input}`);
  return type && writable.includes(type) ? type : 'image/png';
}

export function qualityFor(options: Pick<Options, 'format' | 'quality'>): number {
  return options.format === 'keep' ? KEEP_QUALITY : options.quality;
}

export type Fill = { color: string; rects: Rect[] } | null;

/**
 * What to paint before the picture. JPEG has no transparency, so its whole canvas is filled (the
 * padding colour where there is any border, white otherwise). Otherwise only the border around the
 * picture is painted (the padding band, and the extension when a ratio is reached by padding), so
 * transparent pixels in the picture stay transparent.
 */
export function fillFor(
  plan: Pick<TransformPlan, 'width' | 'height' | 'padding'> & { picture?: Rect },
  options: Pick<Options, 'paddingColor' | 'transparentPadding'>,
  type: EncodeType,
): Fill {
  const { width, height, padding } = plan;
  const picture = plan.picture ?? {
    x: padding,
    y: padding,
    width: width - 2 * padding,
    height: height - 2 * padding,
  };
  const rects = [
    { x: 0, y: 0, width, height: picture.y },
    { x: 0, y: picture.y + picture.height, width, height: height - picture.y - picture.height },
    { x: 0, y: picture.y, width: picture.x, height: picture.height },
    {
      x: picture.x + picture.width,
      y: picture.y,
      width: width - picture.x - picture.width,
      height: picture.height,
    },
  ].filter((r) => r.width > 0 && r.height > 0);
  if (!ENCODE_INFO[type].alpha) {
    return {
      color: rects.length > 0 ? options.paddingColor : code`#ffffff`,
      rects: [{ x: 0, y: 0, width, height }],
    };
  }
  if (rects.length === 0 || options.transparentPadding) return null;
  return { color: options.paddingColor, rects };
}

/** "Holiday.HEIC.jpeg" saved as PNG -> "Holiday.HEIC-transformed.png". */
export function outputName(inputName: string, type: EncodeType): string {
  const stem = baseName(inputName.trim()) || code`image`;
  return code`${stem}-transformed.${ENCODE_INFO[type].extension}`;
}
