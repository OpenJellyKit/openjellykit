import { fitScale } from '@/engines/image-canvas';
import { blurPlane } from '@/engines/pixel-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

export const FILE_NAME = code`with-background`;

export type BackgroundPlan = Size & {
  /** Where the picture is drawn. */
  picture: Rect;
  /** 1 when nothing was scaled down. */
  scale: number;
};

/** The canvas and where the picture sits on it: padding is a share of the shorter side. */
export function planBackground(
  source: Size,
  options: Pick<Options, 'padding'>,
  maxPixels: number,
): BackgroundPlan {
  const share = Number.isFinite(options.padding) ? Math.min(50, Math.max(0, options.padding)) : 0;
  const pad = (Math.min(source.width, source.height) * share) / 100;
  const full = { width: source.width + 2 * pad, height: source.height + 2 * pad };
  const scale = fitScale(full, maxPixels);
  const width = Math.max(1, Math.round(full.width * scale));
  const height = Math.max(1, Math.round(full.height * scale));
  const pictureWidth = Math.max(1, Math.round(source.width * scale));
  const pictureHeight = Math.max(1, Math.round(source.height * scale));
  return {
    width,
    height,
    scale,
    picture: {
      x: Math.round((width - pictureWidth) / 2),
      y: Math.round((height - pictureHeight) / 2),
      width: pictureWidth,
      height: pictureHeight,
    },
  };
}

export type GradientGeometry =
  | { kind: 'linear'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'radial'; cx: number; cy: number; radius: number };

/** Where a two-color gradient starts and ends on a canvas of `size`. */
export function gradientGeometry(size: Size, direction: Options['direction']): GradientGeometry {
  const { width: w, height: h } = size;
  switch (direction) {
    case 'right':
      return { kind: 'linear', x0: 0, y0: 0, x1: w, y1: 0 };
    case 'down-right':
      return { kind: 'linear', x0: 0, y0: 0, x1: w, y1: h };
    case 'up-right':
      return { kind: 'linear', x0: 0, y0: h, x1: w, y1: 0 };
    case 'radial':
      return { kind: 'radial', cx: w / 2, cy: h / 2, radius: Math.hypot(w, h) / 2 };
    default:
      return { kind: 'linear', x0: 0, y0: 0, x1: 0, y1: h };
  }
}

/** Where a background photo goes: Cover fills the canvas (trimming), Contain shows all of it. */
export function placePhoto(photo: Size, canvas: Size, fit: Options['photoFit']): Rect {
  const sx = canvas.width / Math.max(1, photo.width);
  const sy = canvas.height / Math.max(1, photo.height);
  const scale = fit === 'contain' ? Math.min(sx, sy) : Math.max(sx, sy);
  const width = photo.width * scale;
  const height = photo.height * scale;
  return { x: (canvas.width - width) / 2, y: (canvas.height - height) / 2, width, height };
}

/** Feathering width (Gaussian sigma) as a share of the picture's shorter side. */
const FEATHER_SHARE: Record<Options['feather'], number> = {
  none: 0,
  light: 0.002,
  medium: 0.005,
  strong: 0.012,
};

/** The blur sigma in pixels for a feathering level on a picture of `size`; at least 0.75 when on. */
export function featherSigma(size: Size, level: Options['feather']): number {
  const share = FEATHER_SHARE[level] ?? 0;
  if (share === 0) return 0;
  return Math.max(0.75, Math.min(size.width, size.height) * share);
}

export type AlphaCount = { transparent: number; total: number };

/** How many pixels of straight RGBA data are less than fully opaque. */
export function countTransparent(data: Uint8ClampedArray): AlphaCount {
  let transparent = 0;
  for (let index = 3; index < data.length; index += 4) {
    if ((data[index] ?? 255) < 255) transparent += 1;
  }
  return { transparent, total: Math.floor(data.length / 4) };
}

/**
 * Softens the outline of a cut-out, in place. Alpha becomes the lesser of itself and a blurred
 * copy of itself, so the edge fades inwards and nothing spreads outwards into the background:
 * solid areas well inside the shape keep their full opacity, and colour is left alone.
 */
export function featherAlpha(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sigma: number,
): Uint8ClampedArray {
  if (!(sigma > 0) || width <= 0 || height <= 0) return data;
  const count = width * height;
  const alpha = new Uint8ClampedArray(count);
  for (let index = 0; index < count; index += 1) alpha[index] = data[index * 4 + 3] ?? 0;
  const blurred = blurPlane(alpha, width, height, sigma);
  for (let index = 0; index < count; index += 1) {
    const own = alpha[index] ?? 0;
    const soft = blurred[index] ?? 0;
    if (soft < own) data[index * 4 + 3] = soft;
  }
  return data;
}
