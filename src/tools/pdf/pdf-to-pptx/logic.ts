import { parsePageRanges } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { s } from './strings';

/** Office measures in EMU: 914,400 to the inch, 12,700 to the PDF point. */
export const EMU_PER_POINT = 12_700;
export const EMU_PER_INCH = 914_400;
/** Presentation programs accept slides from 1 to 56 inches a side. */
export const MIN_SLIDE_EMU = EMU_PER_INCH;
export const MAX_SLIDE_EMU = 56 * EMU_PER_INCH;
/** Most slides one presentation is made with. */
export const MAX_PAGES = 500;
/** Most bytes of pictures one presentation holds: they all sit in memory while it is zipped. */
export const MAX_OUTPUT_BYTES = 512 * 1024 * 1024;

export const RESOLUTIONS = ['96', '150', '220', '300'] as const;
export type Resolution = (typeof RESOLUTIONS)[number];
export type PictureFormat = 'jpeg' | 'png';

export type Size = { width: number; height: number };
/** A slide's size in EMU. */
export type SlideSize = { cx: number; cy: number };
/** A picture's box on its slide, in EMU. */
export type Placement = { x: number; y: number; cx: number; cy: number };

export const PICTURE_TYPES: Record<
  PictureFormat,
  { mime: 'image/jpeg' | 'image/png'; extension: string }
> = {
  jpeg: { mime: 'image/jpeg', extension: 'jpg' },
  png: { mime: 'image/png', extension: 'png' },
};

/**
 * The zero-based pages to make slides of: every page for an empty selection, otherwise what the
 * person typed, read by the shared page-range grammar ("1-5, 8", "odd", "3-last").
 */
export function choosePages(spec: string, pageCount: number): number[] {
  if (!Number.isInteger(pageCount) || pageCount < 1) throw new ToolError(s.noPages);
  const pages =
    spec.trim() === ''
      ? pageCount > MAX_PAGES
        ? null
        : Array.from({ length: pageCount }, (_, index) => index)
      : parsePageRanges(spec, pageCount, { allowDescending: true });
  const count = pages?.length ?? pageCount;
  if (!pages || count > MAX_PAGES) {
    throw new ToolError(s.tooManyPages(count, MAX_PAGES), { detail: s.tooManyPagesDetail });
  }
  return pages;
}

/** A page's size in points, refused when it cannot be drawn (zero, negative, not a number). */
export function checkPageSize(size: Size, pageNumber: number): Size {
  const { width, height } = size;
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) {
    throw new ToolError(s.pageHasNoSize(pageNumber));
  }
  return { width, height };
}

/**
 * The slide size for a deck whose first page is `first` (points). The slide keeps the page's
 * proportions and real size, scaled down when a side passes 56 inches and up when a side is under
 * 1 inch. A page too long and thin for both (more than 56 to 1) keeps its long side at 56 inches
 * and its short side at 1 inch; its picture is then centred on white. `clamped` says whether the
 * slide differs from the page's own size.
 */
export function slideSize(first: Size): SlideSize & { clamped: boolean } {
  const { width, height } = checkPageSize(first, 1);
  const w = width * EMU_PER_POINT;
  const h = height * EMU_PER_POINT;
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  let k = Math.min(1, MAX_SLIDE_EMU / long);
  if (short * k < MIN_SLIDE_EMU) k = Math.min(MIN_SLIDE_EMU / short, MAX_SLIDE_EMU / long);
  const fit = (value: number) =>
    Math.min(MAX_SLIDE_EMU, Math.max(MIN_SLIDE_EMU, Math.round(value * k)));
  const cx = fit(w);
  const cy = fit(h);
  return { cx, cy, clamped: cx !== Math.round(w) || cy !== Math.round(h) };
}

/**
 * Where a page's picture goes on a slide: as large as fits with its proportions kept, centred.
 * `fitted` is false when it fills the slide (to within a hundredth of a point).
 */
export function placePicture(page: Size, slide: SlideSize): Placement & { fitted: boolean } {
  const { width, height } = page;
  const k = Math.min(slide.cx / width, slide.cy / height);
  const cx = Math.min(slide.cx, Math.max(1, Math.round(width * k)));
  const cy = Math.min(slide.cy, Math.max(1, Math.round(height * k)));
  const x = Math.floor((slide.cx - cx) / 2);
  const y = Math.floor((slide.cy - cy) / 2);
  const tolerance = EMU_PER_POINT / 100;
  return { x, y, cx, cy, fitted: slide.cx - cx > tolerance || slide.cy - cy > tolerance };
}

export type PixelLimits = { maxPixels: number; maxSide: number };

/**
 * The picture's pixel size for a page (points) at a resolution, kept within what the browser can
 * draw: scaled down, proportions kept, when a side or the area would pass the limits. `reduced`
 * says whether that happened.
 */
export function picturePixels(
  page: Size,
  dpi: number,
  limits: PixelLimits,
): { width: number; height: number; reduced: boolean } {
  if (!(Number.isFinite(dpi) && dpi > 0)) throw new ToolError(s.badResolution);
  const w = (page.width * dpi) / 72;
  const h = (page.height * dpi) / 72;
  const k = Math.min(
    1,
    limits.maxSide / w,
    limits.maxSide / h,
    Math.sqrt(limits.maxPixels / (w * h)),
  );
  return {
    width: Math.max(1, Math.floor(w * k)),
    height: Math.max(1, Math.floor(h * k)),
    reduced: k < 1,
  };
}

/** The resolution option as a number, refusing anything that is not one of the choices. */
export function dpiOf(resolution: string): number {
  if (!(RESOLUTIONS as readonly string[]).includes(resolution)) {
    throw new ToolError(s.badResolution);
  }
  return Number(resolution);
}

/** Refuses a deck whose pictures have grown past what one file here may hold. */
export function checkOutputBytes(total: number): void {
  if (total > MAX_OUTPUT_BYTES) {
    throw new ToolError(s.tooLarge(formatBytes(MAX_OUTPUT_BYTES)), { detail: s.tooLargeDetail });
  }
}

/** "Q3 Report.PDF" to "Q3 Report.pptx". */
export function deckFileName(pdfName: string): string {
  const base = pdfName.replace(/\.pdf$/i, '').trim();
  return `${base || 'slides'}.pptx`;
}

/** Page numbers (one-based) written compactly: [3, 4, 5, 9] to "3–5, 9". */
export function pageList(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  let index = 0;
  while (index < sorted.length) {
    const start = sorted[index] as number;
    let end = start;
    while (sorted[index + 1] === end + 1) {
      end += 1;
      index += 1;
    }
    parts.push(end === start ? String(start) : `${start}–${end}`);
    index += 1;
  }
  return parts.join(', ');
}

export type DeckFacts = {
  slides: number;
  slide: SlideSize & { clamped: boolean };
  bytes: number;
  format: PictureFormat;
  dpi: number;
  /** One-based numbers of the pages drawn below the chosen resolution. */
  reduced: number[];
  /** How many pages were fitted onto a slide of another shape. */
  fitted: number;
};

/** What the person is told after the presentation is made. */
export function deckReport(facts: DeckFacts): Readout {
  const inches = (emu: number) => s.inches(emu / EMU_PER_INCH);
  const notes: ReadoutSection[] = [{ kind: 'note', tone: 'info', text: s.notEditable }];
  if (facts.slide.clamped) notes.push({ kind: 'note', tone: 'warn', text: s.clampedSlide });
  if (facts.fitted > 0)
    notes.push({ kind: 'note', tone: 'info', text: s.fittedPages(facts.fitted) });
  if (facts.reduced.length > 0) {
    notes.push({ kind: 'note', tone: 'warn', text: s.reducedPages(pageList(facts.reduced)) });
  }
  return {
    summary: { tone: 'ok', text: s.summary(facts.slides) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.slides, value: String(facts.slides) },
          {
            label: s.slideSize,
            value: s.slideSizeValue(inches(facts.slide.cx), inches(facts.slide.cy)),
            hint: s.sizeRule,
          },
          { label: s.fileSize, value: s.bytes(facts.bytes) },
          {
            label: s.pictures,
            value: s.pictureValue(facts.format === 'jpeg' ? 'JPEG' : 'PNG', facts.dpi),
          },
        ],
      },
      ...notes,
    ],
  };
}
