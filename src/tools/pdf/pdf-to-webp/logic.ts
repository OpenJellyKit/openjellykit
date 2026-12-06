import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** WebP cannot store an image wider or taller than this. */
export const MAX_WEBP_SIDE = 16_383;
/**
 * iPhones and iPads hand back a blank canvas above about 16.7 million pixels,
 * without an error, so every browser is held to that.
 */
export const MAX_PIXELS = 16_777_216;

export type OutputFormat = 'webp' | 'png';

export const FORMAT_INFO: Record<OutputFormat, { mime: string; extension: string }> = {
  webp: { mime: 'image/webp', extension: 'webp' },
  png: { mime: 'image/png', extension: 'png' },
};

/** A PDF point is 1/72 inch, so the scale for a resolution is dpi / 72. */
export function scaleForDpi(dpi: number): number {
  return dpi / 72;
}

/**
 * The pixel size of a page drawn at `dpi`. Refuses, naming the page, what no
 * browser could encode as WebP or what an iPhone would draw blank.
 */
export function pagePixels(
  page: number,
  widthPoints: number,
  heightPoints: number,
  dpi: number,
): { width: number; height: number } {
  const scale = scaleForDpi(dpi);
  const width = Math.max(1, Math.floor(Math.abs(widthPoints) * scale));
  const height = Math.max(1, Math.floor(Math.abs(heightPoints) * scale));
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    Number.isNaN(width) ||
    Number.isNaN(height) ||
    width > MAX_WEBP_SIDE ||
    height > MAX_WEBP_SIDE ||
    width * height > MAX_PIXELS
  ) {
    throw new ToolError(s.pageTooLarge(page), { detail: s.pageTooLargeDetail(width, height) });
  }
  return { width, height };
}

/** "Report.pdf", page 3 of 120 -> "Report-page-003.webp", padded so names sort in page order. */
export function pageImageName(
  pdfName: string,
  page: number,
  totalPages: number,
  format: OutputFormat,
): string {
  const base = pdfName.replace(/\.pdf$/i, '').trim() || 'document';
  const digits = Math.max(2, String(totalPages).length);
  return `${base}-page-${String(page).padStart(digits, '0')}.${FORMAT_INFO[format].extension}`;
}

/** The encoder's 0 to 1 quality from the slider's 1 to 100. */
export function webpQuality(quality: number): number {
  const clamped = Number.isFinite(quality) ? Math.min(100, Math.max(1, Math.round(quality))) : 80;
  return clamped / 100;
}

/** What to write, given whether this browser can encode WebP and whether PNG is acceptable. */
export function chooseFormat(canWriteWebp: boolean, fallback: boolean): OutputFormat {
  if (canWriteWebp) return 'webp';
  if (fallback) return 'png';
  throw new ToolError(s.cannotWriteWebp, { detail: s.cannotWriteWebpHelp });
}
