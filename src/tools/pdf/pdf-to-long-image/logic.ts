import { parsePageRanges } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

export const MIN_WIDTH = 320;
export const MAX_WIDTH = 4096;
export const MAX_GAP = 400;
/** Most pages stitched in one go. */
export const MAX_PAGES = 1000;
/** Most bytes of pictures handed over at once: several parts are zipped in memory. */
export const MAX_OUTPUT_BYTES = 512 * 1024 * 1024;

export type ImageFormat = 'jpeg' | 'png';
export const IMAGE_TYPES: Record<
  ImageFormat,
  { mime: 'image/jpeg' | 'image/png'; extension: string }
> = {
  jpeg: { mime: 'image/jpeg', extension: 'jpg' },
  png: { mime: 'image/png', extension: 'png' },
};

/** A page as the file describes it: its media box in points and its rotation in degrees. */
export type PageBox = { index: number; width: number; height: number; rotation: number };

/** What this browser can draw on one canvas: an area in pixels and a longest side. */
export type CanvasLimits = { maxPixels: number; maxSide: number };

/** One page placed on its picture, in pixels. `index` is the page's zero-based place in the PDF. */
export type PlacedPage = {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Scaled below the chosen width because, at that width, it was taller than a picture can be. */
  shrunk: boolean;
};

export type Part = { width: number; height: number; pages: PlacedPage[] };

export type LongPlan = {
  width: number;
  /** The tallest a picture may be at this width in this browser. */
  maxHeight: number;
  parts: Part[];
  /** One-based numbers of the pages scaled down to fit. */
  shrunk: number[];
};

/**
 * The zero-based pages to stitch: every page for an empty selection, otherwise what the person
 * typed, read by the shared page-range grammar ("1-5, 8", "odd", "3-last").
 */
export function choosePages(spec: string, pageCount: number): number[] {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new ToolError(s.noPages);
  if (spec.trim() === '') {
    if (pageCount > MAX_PAGES) {
      throw new ToolError(s.tooManyPages(pageCount, MAX_PAGES), { detail: s.tooManyPagesDetail });
    }
    return Array.from({ length: pageCount }, (_, index) => index);
  }
  const pages = parsePageRanges(spec, pageCount, { allowDescending: true });
  if (pages.length > MAX_PAGES) {
    throw new ToolError(s.tooManyPages(pages.length, MAX_PAGES), {
      detail: s.tooManyPagesDetail,
    });
  }
  return pages;
}

/** The page as it is shown: width and height swapped for a quarter turn. Refuses unusable sizes. */
export function shownSize(page: PageBox): { width: number; height: number } {
  const { width, height } = page;
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) {
    throw new ToolError(s.pageHasNoSize(page.index + 1));
  }
  const turn = Number.isFinite(page.rotation) ? ((Math.round(page.rotation / 90) % 4) + 4) % 4 : 0;
  return turn % 2 === 1 ? { width: height, height: width } : { width, height };
}

/** The width option, refused unless it is a whole number of pixels in range. */
export function checkWidth(width: number): number {
  if (!Number.isInteger(width) || width < MIN_WIDTH || width > MAX_WIDTH) {
    throw new ToolError(s.badWidth(MIN_WIDTH, MAX_WIDTH));
  }
  return width;
}

/** The gap option, refused unless it is a whole number of pixels in range. */
export function checkGap(gap: number): number {
  if (!Number.isInteger(gap) || gap < 0 || gap > MAX_GAP) throw new ToolError(s.badGap(MAX_GAP));
  return gap;
}

/** The tallest picture this browser can draw at a width: its side limit, or its area over the width. */
export function maxHeightFor(width: number, limits: CanvasLimits): number {
  const maxSide = Number.isFinite(limits.maxSide) ? Math.floor(limits.maxSide) : 0;
  const maxPixels = Number.isFinite(limits.maxPixels) ? Math.floor(limits.maxPixels) : 0;
  if (width > maxSide || width > maxPixels) {
    throw new ToolError(s.widthTooLarge(width), { detail: s.widthTooLargeDetail });
  }
  return Math.min(maxSide, Math.floor(maxPixels / width));
}

/**
 * Lays the pages out top to bottom at one width, and decides before anything is drawn how many
 * pictures are needed. Every page is scaled to the chosen width. Pictures are filled in reading
 * order and a new one begins only when the next page would not fit under this browser's limit, so
 * the split always falls between pages and no picture could have held one more page. A page that
 * at the chosen width is taller than a picture can be is scaled down until it is exactly as tall
 * as the limit allows, keeping its proportions, and centred left to right; it is listed in
 * `shrunk`. The gap goes between pages, never above the first or below the last.
 */
export function planLongImage(
  pages: readonly PageBox[],
  options: { width: number; gap: number },
  limits: CanvasLimits,
): LongPlan {
  if (pages.length === 0) throw new ToolError(s.noPages);
  if (pages.length > MAX_PAGES) {
    throw new ToolError(s.tooManyPages(pages.length, MAX_PAGES), { detail: s.tooManyPagesDetail });
  }
  const width = checkWidth(options.width);
  const gap = checkGap(options.gap);
  const maxHeight = maxHeightFor(width, limits);

  const parts: Part[] = [];
  const shrunk: number[] = [];
  let current: Part | null = null;
  for (const page of pages) {
    const shown = shownSize(page);
    let placedWidth = width;
    let height = Math.max(1, Math.round((shown.height * width) / shown.width));
    const tooTall = height > maxHeight;
    if (tooTall) {
      height = maxHeight;
      placedWidth = Math.min(
        width,
        Math.max(1, Math.round((shown.width * maxHeight) / shown.height)),
      );
      shrunk.push(page.index + 1);
    }
    if (current && current.height + gap + height > maxHeight) current = null;
    if (!current) {
      current = { width, height: 0, pages: [] };
      parts.push(current);
    }
    const y = current.pages.length === 0 ? 0 : current.height + gap;
    current.pages.push({
      index: page.index,
      x: Math.floor((width - placedWidth) / 2),
      y,
      width: placedWidth,
      height,
      shrunk: tooTall,
    });
    current.height = y + height;
  }
  return { width, maxHeight, parts, shrunk };
}

/** Refuses pictures that have grown past what this tool hands over at once. */
export function checkOutputBytes(total: number): void {
  if (total > MAX_OUTPUT_BYTES) {
    throw new ToolError(s.tooLarge(formatBytes(MAX_OUTPUT_BYTES)), { detail: s.tooLargeDetail });
  }
}

function baseOf(pdfName: string): string {
  return pdfName.replace(/\.pdf$/i, '').trim() || 'document';
}

/** "report.pdf" to "report-long.jpg". */
export function imageName(pdfName: string, format: ImageFormat): string {
  return `${baseOf(pdfName)}-long.${IMAGE_TYPES[format].extension}`;
}

/** "report.pdf", part 2 of 12, to "report-long-02-of-12.png": numbers padded so names sort. */
export function partName(
  pdfName: string,
  part: number,
  parts: number,
  format: ImageFormat,
): string {
  const digits = Math.max(2, String(parts).length);
  return `${baseOf(pdfName)}-long-${String(part).padStart(digits, '0')}-of-${parts}.${IMAGE_TYPES[format].extension}`;
}

/** "report.pdf" to "report-long.zip". */
export function zipName(pdfName: string): string {
  return `${baseOf(pdfName)}-long.zip`;
}

/** Page numbers (one-based) written compactly: [3, 4, 5, 9] to "3–5, 9". */
export function pageList(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const groups: string[] = [];
  for (let at = 0; at < sorted.length;) {
    const first = sorted[at] as number;
    let last = first;
    while (sorted[at + 1] === last + 1) {
      last += 1;
      at += 1;
    }
    groups.push(first === last ? String(first) : `${first}–${last}`);
    at += 1;
  }
  return groups.join(', ');
}

/** What the person is told once the pictures are made. */
export function longReport(plan: LongPlan, limits: CanvasLimits, bytes: number): Readout {
  const pages = plan.parts.reduce((sum, part) => sum + part.pages.length, 0);
  const tallest = Math.max(...plan.parts.map((part) => part.height));
  const one = plan.parts.length === 1;
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.pagesStat, value: String(pages) },
        { label: s.picturesStat, value: String(plan.parts.length) },
        {
          label: s.sizeStat,
          value: one ? s.sizeValue(plan.width, tallest) : s.tallestValue(plan.width, tallest),
        },
        { label: s.fileSize, value: s.bytes(bytes) },
      ],
    },
  ];
  if (!one) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.whySplit(
        plan.parts.length,
        plan.maxHeight,
        plan.width,
        limits.maxSide,
        formatNumber(limits.maxPixels / 1e6, 1),
      ),
    });
    sections.push({
      kind: 'rows',
      title: s.partsTitle,
      rows: plan.parts.slice(0, 200).map((part, at) => ({
        label: s.partPages(
          at + 1,
          (part.pages[0]?.index ?? 0) + 1,
          (part.pages[part.pages.length - 1]?.index ?? 0) + 1,
        ),
        value: s.sizeValue(part.width, part.height),
      })),
    });
  }
  if (plan.shrunk.length > 0) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.shrunk(pageList(plan.shrunk), plan.maxHeight),
    });
  }
  return {
    summary: {
      tone: 'ok',
      text: one
        ? s.summaryOne(pages, plan.width, tallest)
        : s.summaryParts(pages, plan.parts.length),
    },
    sections,
  };
}
