import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** The largest canvas iPhones draw (4096 × 4096 pixels in all); above it they hand back a blank one. */
export const CANVAS_PIXEL_LIMIT = 4096 * 4096;
/** The longest side any browser draws. */
export const CANVAS_SIDE_LIMIT = 16_384;

export const MIN_DPI = 36;
export const MAX_DPI = 600;

export type RasterSize = {
  /** Pixels across and down. */
  width: number;
  height: number;
  /** Pixels per PDF point actually used (dpi / 72, or less when the page had to be reduced). */
  scale: number;
  /** The resolution actually used, rounded down to a whole DPI. */
  dpi: number;
  /** True when the page was drawn below the asked resolution to fit the canvas limits. */
  reduced: boolean;
};

/** Throws unless `dpi` is a number in the range this engine draws at. */
export function checkDpi(dpi: number): void {
  if (!Number.isFinite(dpi) || dpi < MIN_DPI || dpi > MAX_DPI) {
    throw new ToolError(s.badResolution(MIN_DPI, MAX_DPI));
  }
}

/**
 * The pixel size of a page `width` × `height` points drawn at `dpi`. A page
 * that would need more than `maxPixels` pixels, or a side over 16,384, is
 * drawn at the highest resolution that fits instead, and says so.
 */
export function rasterSize(
  width: number,
  height: number,
  dpi: number,
  maxPixels: number = CANVAS_PIXEL_LIMIT,
): RasterSize {
  checkDpi(dpi);
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) {
    throw new ToolError(s.badPageSize, { detail: s.badPageSizeDetail });
  }
  const pixels = (k: number) => ({
    w: Math.max(1, Math.round(width * k)),
    h: Math.max(1, Math.round(height * k)),
  });
  const fits = (k: number) => {
    const { w, h } = pixels(k);
    return w <= CANVAS_SIDE_LIMIT && h <= CANVAS_SIDE_LIMIT && w * h <= maxPixels;
  };
  let scale = dpi / 72;
  let reduced = false;
  if (!fits(scale)) {
    reduced = true;
    scale = Math.min(
      Math.sqrt(maxPixels / (width * height)),
      CANVAS_SIDE_LIMIT / width,
      CANVAS_SIDE_LIMIT / height,
    );
    // Rounding can push one side over; step down until it fits.
    while (!fits(scale) && scale > 1e-6) scale *= 0.999;
  }
  const { w, h } = pixels(scale);
  return { width: w, height: h, scale, dpi: Math.floor(scale * 72 + 1e-9), reduced };
}
