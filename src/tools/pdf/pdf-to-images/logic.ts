import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type ImageFormat = 'png' | 'jpeg';
export type RenderOptions = { format: ImageFormat; dpi: '72' | '144' | '300'; quality: number };

export const FORMATS: Record<ImageFormat, { mime: string; extension: string }> = {
  png: { mime: 'image/png', extension: 'png' },
  jpeg: { mime: 'image/jpeg', extension: 'jpg' },
};

const MAX_SIDE = 16_384;
const MAX_AREA = 120_000_000;

/** PDF user space is 72 units per inch, so the scale is simply dpi / 72. */
export function scaleForDpi(dpi: number): number {
  return dpi / 72;
}

/** Pixel size of a page at a resolution. Throws if a browser could not draw it. */
export function pixelSize(
  pageWidth: number,
  pageHeight: number,
  dpi: number,
  maxArea = MAX_AREA,
): { width: number; height: number } {
  const scale = scaleForDpi(dpi);
  const width = Math.max(1, Math.floor(pageWidth * scale));
  const height = Math.max(1, Math.floor(pageHeight * scale));
  const areaLimit = Math.min(MAX_AREA, maxArea);
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > areaLimit) {
    throw new ToolError(s.thisPageIsToo, {
      detail: s.itWouldBePixels(width, height),
    });
  }
  return { width, height };
}

/**
 * "report.pdf", page 3 of 120 -> "report-page-003.png". Numbers are padded to
 * the width of the page count so files sort correctly everywhere.
 */
export function pageFileName(
  pdfName: string,
  page: number,
  totalPages: number,
  format: ImageFormat,
): string {
  const base = pdfName.replace(/\.pdf$/i, '') || 'document';
  const digits = Math.max(2, String(totalPages).length);
  return `${base}-page-${String(page).padStart(digits, '0')}.${FORMATS[format].extension}`;
}

/** Canvas quality argument (0 to 1) for JPEG; undefined for PNG. */
export function encoderQuality(format: ImageFormat, quality: number): number | undefined {
  return format === 'jpeg' ? Math.min(100, Math.max(1, Math.round(quality))) / 100 : undefined;
}
