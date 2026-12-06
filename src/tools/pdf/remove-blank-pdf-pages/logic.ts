import {
  livePages,
  pdfFileName,
  removeEntries,
  restoreAll,
  type PageEntry,
  type PageList,
} from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { formatFixed } from '@/lib/format';
import { s } from './strings';

/** Each page is drawn with its longer side this many pixels long before it is measured. */
export const RENDER_SIDE = 500;
/**
 * How far, on the 0 to 255 scale, a pixel's red, green or blue must be from
 * the paper's before it counts as a mark: about a sixth of the range. Scanner
 * grain, faint show-through and pale watermarks stay under it; print, pen,
 * pencil and strong colour go over it. At RENDER_SIDE the strokes of small
 * text are thinner than a pixel and come out paler than their ink, so a wider
 * margin would lose grey text altogether.
 */
export const NOISE_MARGIN = 40;
/** A page whose paper is darker than this (luminance, 0 to 255) has a dark background. */
export const DARK_PAPER = 160;
/** A page whose paper's channels spread wider than this is coloured, not paper. */
export const COLOURED_PAPER = 64;
/** The most pages one check measures; the page grid holds as many. */
export const MAX_SCAN_PAGES = 5000;

export type Background = 'paper' | 'dark' | 'coloured';
export type Rgb = { r: number; g: number; b: number };

export type InkMeasure = {
  /** Share of the page's pixels that are marks, 0 to 1. */
  ink: number;
  /** What the page's background is: paper, or a dark or coloured fill. */
  background: Background;
  /** The paper colour: the median of each channel. */
  paper: Rgb;
};

/** A page measured, or a page the renderer could not draw (never counted as blank). */
export type PageScan =
  { pageIndex: number; measure: InkMeasure } | { pageIndex: number; failed: true };

/** The canvas size and scale for a page of this shown size, in points. */
export function renderSize(
  width: number,
  height: number,
): { width: number; height: number; scale: number } {
  const longer = Math.max(width, height);
  if (!(longer > 0) || !Number.isFinite(longer)) return { width: 1, height: 1, scale: 1 };
  const scale = RENDER_SIDE / longer;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}

function median(histogram: Uint32Array, count: number): number {
  const half = Math.ceil(count / 2);
  let seen = 0;
  for (let value = 0; value < 256; value += 1) {
    seen += histogram[value] ?? 0;
    if (seen >= half) return value;
  }
  return 255;
}

/**
 * How much of a page is ink, from RGBA pixels (as `getImageData` gives them).
 *
 * Every pixel is laid over white paper first, so transparency reads as paper.
 * The paper colour is the median of each channel, which is the background on
 * any page that is mostly background. A pixel is ink when any of its channels
 * is more than NOISE_MARGIN from the paper's: dark marks and strong colours
 * count, white on white and faint grey do not. A page whose median is dark, or
 * strongly coloured, has a background of its own and is reported as such.
 */
export function measureInk(pixels: ArrayLike<number>, width: number, height: number): InkMeasure {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('The page image has no pixels.');
  }
  const count = width * height;
  if (pixels.length < count * 4) throw new RangeError('The pixel data is shorter than the page.');

  const reds = new Uint32Array(256);
  const greens = new Uint32Array(256);
  const blues = new Uint32Array(256);
  const over = (channel: number, alpha: number) =>
    Math.round((channel * alpha + 255 * (255 - alpha)) / 255);
  for (let at = 0; at < count * 4; at += 4) {
    const alpha = pixels[at + 3] ?? 255;
    reds[over(pixels[at] ?? 255, alpha)]! += 1;
    greens[over(pixels[at + 1] ?? 255, alpha)]! += 1;
    blues[over(pixels[at + 2] ?? 255, alpha)]! += 1;
  }
  const paper = { r: median(reds, count), g: median(greens, count), b: median(blues, count) };
  const luminance = 0.2126 * paper.r + 0.7152 * paper.g + 0.0722 * paper.b;
  const spread = Math.max(paper.r, paper.g, paper.b) - Math.min(paper.r, paper.g, paper.b);
  const background: Background =
    luminance < DARK_PAPER ? 'dark' : spread > COLOURED_PAPER ? 'coloured' : 'paper';

  let inked = 0;
  for (let at = 0; at < count * 4; at += 4) {
    const alpha = pixels[at + 3] ?? 255;
    if (
      Math.abs(over(pixels[at] ?? 255, alpha) - paper.r) > NOISE_MARGIN ||
      Math.abs(over(pixels[at + 1] ?? 255, alpha) - paper.g) > NOISE_MARGIN ||
      Math.abs(over(pixels[at + 2] ?? 255, alpha) - paper.b) > NOISE_MARGIN
    ) {
      inked += 1;
    }
  }
  return { ink: inked / count, background, paper };
}

/** Blank: paper background, and no more ink than `thresholdPercent` per cent of the page. */
export function isBlank(measure: InkMeasure, thresholdPercent: number): boolean {
  // The tolerance keeps a slider value such as 0.07 from losing to floating point.
  return measure.background === 'paper' && measure.ink * 100 <= thresholdPercent + 1e-9;
}

/** Zero-based indices of the pages that look blank, in page order. */
export function blankPages(scans: readonly PageScan[], thresholdPercent: number): number[] {
  return scans
    .flatMap((scan) =>
      'measure' in scan && isBlank(scan.measure, thresholdPercent) ? [scan.pageIndex] : [],
    )
    .sort((a, b) => a - b);
}

/** Pages measured but kept, closest to blank first (least ink), at most `count` of them. */
export function closestKept(
  scans: readonly PageScan[],
  thresholdPercent: number,
  count: number,
): number[] {
  return scans
    .flatMap((scan) =>
      'measure' in scan && !isBlank(scan.measure, thresholdPercent) ? [scan] : [],
    )
    .sort((a, b) => {
      const order = (scan: typeof a) => (scan.measure.background === 'paper' ? 0 : 1);
      return order(a) - order(b) || a.measure.ink - b.measure.ink || a.pageIndex - b.pageIndex;
    })
    .slice(0, Math.max(0, count))
    .map((scan) => scan.pageIndex);
}

/** The pages the renderer could not draw, as zero-based indices. */
export function failedPages(scans: readonly PageScan[]): number[] {
  return scans.flatMap((scan) => ('failed' in scan ? [scan.pageIndex] : [])).sort((a, b) => a - b);
}

/** Marks exactly the given pages (zero-based, as in the file) for removal; the rest are kept. */
export function markPicks(list: PageList, picks: Iterable<number>): PageList {
  const wanted = new Set(picks);
  const ids = list.pages
    .filter((page) => page.source !== null && wanted.has(page.pageIndex))
    .map((page) => page.id);
  return removeEntries(restoreAll(list), ids);
}

/** An ink share as people read it: "0.04 %", "under 0.01 %", "0 %". */
export function inkText(ink: number): string {
  const percent = ink * 100;
  if (percent === 0) return s.inkPercent('0');
  if (percent < 0.005) return s.underHundredth;
  return s.inkPercent(formatFixed(percent, 2));
}

/**
 * One-based page numbers as short ranges, "2, 5-7, 9"; past `limit` groups the
 * rest are counted, not listed.
 */
export function pageRanges(numbers: readonly number[], limit = 12): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const groups: { text: string; pages: number }[] = [];
  for (let at = 0; at < sorted.length; at += 1) {
    const start = sorted[at] as number;
    let end = start;
    while (sorted[at + 1] === end + 1) {
      at += 1;
      end += 1;
    }
    if (end - start >= 2) groups.push({ text: `${start}-${end}`, pages: end - start + 1 });
    else
      for (let page = start; page <= end; page += 1) groups.push({ text: String(page), pages: 1 });
  }
  const shown = groups.slice(0, Math.max(1, limit));
  const text = shown.map((group) => group.text).join(', ');
  if (shown.length === groups.length) return text;
  const more = groups.slice(shown.length).reduce((sum, group) => sum + group.pages, 0);
  return s.pageList(text, more);
}

/** The removed pages, one-based as in the file. */
function removedNumbers(list: PageList): number[] {
  return list.pages.filter((page) => page.removed).map((page) => page.pageIndex + 1);
}

/** The line beside the save button: how many pages go, out of how many, and which. */
export function removalNote(list: PageList): string | undefined {
  const removed = removedNumbers(list);
  if (removed.length === 0) return undefined;
  return s.note(removed.length, list.pages.length, pageRanges(removed));
}

/**
 * What to write: the pages not marked, in the file's order, copied as they
 * are, as "<name>-blank-pages-removed.pdf". Refuses when nothing is marked
 * (the result would be the file itself) and when everything is.
 */
export function removalPlan(
  list: PageList,
  fileName: string,
): { files: { name: string; pages: PageEntry[] }[] } {
  const kept = livePages(list);
  if (kept.length === list.pages.length) {
    throw new ToolError(s.nothingMarked, { detail: s.nothingMarkedDetail });
  }
  if (kept.length === 0) {
    throw new ToolError(s.everythingMarked, { detail: s.everythingMarkedDetail });
  }
  return { files: [{ name: pdfFileName(fileName, s.suffix), pages: kept }] };
}
