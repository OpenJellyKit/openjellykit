import { clampMark, markFromEdges, markToPixels, type Mark, type Size } from '@/engines/page-marks';
import { assemblePages, openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import type { PlacedRun } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { createPruner, Unverifiable } from './prune';
import { s } from './strings';

/* ------------------------------------------------------------------------ */
/* Boxes                                                                     */
/* ------------------------------------------------------------------------ */

/** One redaction: a rectangle on one page. */
export type RedactBox = {
  id: string;
  /** One-based. */
  page: number;
  mark: Mark;
};

/** Most boxes on one document. */
export const MOST_BOXES = 2000;

/** Where a box added from the keyboard starts: a band across the middle of the page. */
export const STARTING_MARK: Mark = { x: 0.3, y: 0.46, width: 0.4, height: 0.05 };

export type Summary = { boxes: number; pages: number };

export function summarize(boxes: readonly Pick<RedactBox, 'page'>[]): Summary {
  return { boxes: boxes.length, pages: new Set(boxes.map((box) => box.page)).size };
}

/** True when two marks are the same rectangle to within a thousandth of the page. */
function sameMark(a: Mark, b: Mark): boolean {
  const near = (p: number, q: number) => Math.abs(p - q) < 0.001;
  return near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height);
}

/**
 * The marks of `found` that no box on that page already covers exactly, so
 * marking the same search twice does not stack boxes on each other.
 */
export function newMarks(
  found: readonly Mark[],
  page: number,
  boxes: readonly Pick<RedactBox, 'page' | 'mark'>[],
): Mark[] {
  const here = boxes.filter((box) => box.page === page).map((box) => box.mark);
  const fresh: Mark[] = [];
  for (const mark of found) {
    if (here.some((other) => sameMark(mark, other)) || fresh.some((other) => sameMark(mark, other)))
      continue;
    fresh.push(mark);
  }
  return fresh;
}

/* ------------------------------------------------------------------------ */
/* Finding text                                                              */
/* ------------------------------------------------------------------------ */

export type SearchKind = 'text' | 'email' | 'ssn' | 'number';

/** Longest text searched for, in UTF-16 units. */
export const MOST_QUERY = 200;
/** Most matches one search marks. */
export const MOST_MATCHES = 500;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What a search looks for: a pattern, and for some a second look at what surrounds a match. */
export type Search = {
  pattern: RegExp;
  /** Whether the match of `text` from `from` up to `to` counts. Default: every match does. */
  accept?: (text: string, from: number, to: number) => boolean;
};

const DIGIT_OR_HYPHEN = /[\p{N}-]/u;

/**
 * What a search runs. Text a person types is matched literally, with any run
 * of spaces in it matching any run of spaces in the document (a line rebuilt
 * from a PDF does not keep the spaces as typed). The presets are written to
 * err towards marking: a box too many is seen and removed, one too few is a
 * leak.
 */
export function searchFor(
  kind: SearchKind,
  query: string,
  options: { matchCase?: boolean } = {},
): Search {
  switch (kind) {
    case 'email':
      return { pattern: /[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu };
    case 'ssn':
      return {
        // 123-45-6789, with a hyphen, a dash or a space between the groups.
        pattern: /\p{Nd}{3}[-\u2010-\u2015 ]\p{Nd}{2}[-\u2010-\u2015 ]\p{Nd}{4}/gu,
        // Not the middle of a longer number. Checked here, not with a lookbehind, which
        // older Safari cannot compile.
        accept: (text, from, to) =>
          !DIGIT_OR_HYPHEN.test(text[from - 1] ?? '') && !DIGIT_OR_HYPHEN.test(text[to] ?? ''),
      };
    case 'number':
      // Eight or more digits, with spaces, dots, hyphens, slashes or brackets between them:
      // phone, card, account and reference numbers.
      return { pattern: /\+?\p{Nd}(?:[ .\-/()]{0,2}\p{Nd}){7,}/gu };
    default: {
      const text = query.normalize('NFC').trim();
      if (text === '') throw new ToolError(s.enterQuery);
      if (text.length > MOST_QUERY) throw new ToolError(s.queryTooLong(MOST_QUERY));
      const source = text.split(/\s+/).map(escapeRegExp).join('\\s+');
      return { pattern: new RegExp(source, options.matchCase ? 'gu' : 'giu') };
    }
  }
}

/** Runs on one baseline, joined into the text a person reads, with where each run sits in it. */
type Line = { text: string; spans: { start: number; end: number; run: PlacedRun }[] };

/**
 * Rebuilds lines from a page's runs: horizontal runs whose baselines are
 * within 40% of the font size share a line, left to right, with a space where
 * a gap is wider than 15% of the size. A phrase split across runs (one per
 * word, as many files store text) is then one string to search.
 */
export function linesOf(runs: readonly PlacedRun[]): Line[] {
  const flat = runs
    .filter((run) => run.horizontal && run.text !== '')
    .map((run) => {
      const text = run.text.normalize('NFC');
      return text === run.text ? run : { ...run, text };
    });
  const sorted = [...flat].sort((a, b) => a.baseline - b.baseline || a.x0 - b.x0);
  const groups: PlacedRun[][] = [];
  for (const run of sorted) {
    const last = groups[groups.length - 1];
    const anchor = last?.[0];
    // Measured against the larger of the two, so a small superscript stays with its line.
    const reach = anchor ? 0.4 * Math.max(anchor.size, run.size) : 0;
    if (last && anchor && Math.abs(run.baseline - anchor.baseline) <= reach) {
      last.push(run);
    } else groups.push([run]);
  }
  return groups.map((group) => {
    group.sort((a, b) => a.x0 - b.x0);
    let text = '';
    const spans: Line['spans'] = [];
    let previous: PlacedRun | undefined;
    for (const run of group) {
      const gap = previous ? run.x0 - previous.x1 : 0;
      const spaced = text.endsWith(' ') || run.text.startsWith(' ');
      if (previous && gap > 0.15 * Math.max(previous.size, run.size) && !spaced) text += ' ';
      spans.push({ start: text.length, end: text.length + run.text.length, run });
      text += run.text;
      previous = run;
    }
    return { text, spans };
  });
}

/** How wide a piece of text is drawn, in any unit: only proportions are used. */
export type Measure = (text: string) => number;

/** One unit a character: right for fixed-width type, a fair guess for the rest. */
export const uniformMeasure: Measure = (text) => [...text].length;

/** Extra room around a match, as shares of the font size: positions inside a run are estimated. */
const PAD_ACROSS = 0.18;
const PAD_UPRIGHT = 0.08;

/**
 * Marks over every match of `search` on one page, in fractions of the page
 * as shown. Where a match is part of a run, its left and right edges are
 * placed by measuring the text before and up to it against the whole run
 * (`measure`), then padded; a match across several runs gets one mark from its
 * first edge to its last. Text that does not read left to right on the shown
 * page is marked a whole run at a time, since nothing says where in it a
 * match starts. At most `limit` marks are returned.
 */
export function findMarks(
  runs: readonly PlacedRun[],
  search: Search,
  shown: Size,
  measure: Measure = uniformMeasure,
  limit: number = MOST_MATCHES,
): Mark[] {
  const marks: Mark[] = [];
  const { pattern, accept } = search;
  const global = new RegExp(
    pattern.source,
    pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
  );
  const add = (
    edges: { left: number; top: number; right: number; bottom: number },
    size: number,
  ) => {
    if (marks.length >= limit) return;
    const mark = markFromEdges(
      {
        left: edges.left - PAD_ACROSS * size,
        right: edges.right + PAD_ACROSS * size,
        top: edges.top - PAD_UPRIGHT * size,
        bottom: edges.bottom + PAD_UPRIGHT * size,
      },
      shown,
    );
    if (mark) marks.push(mark);
  };

  for (const line of linesOf(runs)) {
    for (const match of line.text.matchAll(global)) {
      if (match[0] === '') continue;
      const from = match.index;
      const to = from + match[0].length;
      if (accept && !accept(line.text, from, to)) continue;
      let left = Number.POSITIVE_INFINITY;
      let right = Number.NEGATIVE_INFINITY;
      let top = Number.POSITIVE_INFINITY;
      let bottom = Number.NEGATIVE_INFINITY;
      let size = 0;
      for (const span of line.spans) {
        if (span.end <= from || span.start >= to) continue;
        const { run } = span;
        const whole = measure(run.text);
        const across = run.x1 - run.x0;
        const at = (index: number) =>
          whole > 0 ? (measure(run.text.slice(0, index)) / whole) * across : 0;
        const a = at(Math.max(0, from - span.start));
        const b = at(Math.min(run.text.length, to - span.start));
        // Right-to-left text runs from the run's right edge.
        left = Math.min(left, run.rtl ? run.x1 - b : run.x0 + a);
        right = Math.max(right, run.rtl ? run.x1 - a : run.x0 + b);
        top = Math.min(top, run.top);
        bottom = Math.max(bottom, run.bottom);
        size = Math.max(size, run.size);
      }
      if (right > left) add({ left, top, right, bottom }, size);
    }
  }
  for (const run of runs) {
    if (run.horizontal || run.text === '') continue;
    const text = run.text.normalize('NFC');
    const hit = [...text.matchAll(global)].some(
      (match) =>
        match[0] !== '' && (!accept || accept(text, match.index, match.index + match[0].length)),
    );
    if (hit) add({ left: run.x0, top: run.top, right: run.x1, bottom: run.bottom }, run.size);
  }
  return marks;
}

/* ------------------------------------------------------------------------ */
/* Flattening                                                                */
/* ------------------------------------------------------------------------ */

export const DPI_CHOICES = [150, 200, 300] as const;

/** The resolution chosen, as a number; anything else is refused. */
export function chosenDpi(options: Pick<Options, 'dpi'>): number {
  const dpi = Number(options.dpi);
  if (!(DPI_CHOICES as readonly number[]).includes(dpi)) throw new ToolError(s.badResolution);
  return dpi;
}

/**
 * The pages (one-based, ascending) that are drawn and saved as pictures: every
 * page with a box, any page that must be flattened for another reason
 * (`forced`), or all of them.
 */
export function pagesToFlatten(
  boxes: readonly Pick<RedactBox, 'page'>[],
  pageCount: number,
  flattenAll: boolean,
  forced: readonly number[] = [],
): number[] {
  if (flattenAll) return Array.from({ length: pageCount }, (_unused, index) => index + 1);
  const pages = new Set<number>();
  for (const page of [...boxes.map((box) => box.page), ...forced]) {
    if (Number.isInteger(page) && page >= 1 && page <= pageCount) pages.add(page);
  }
  return [...pages].sort((a, b) => a - b);
}

/** Refuses boxes that cannot be applied: too many, or one on a page the document lacks. */
export function checkBoxes(boxes: readonly Pick<RedactBox, 'page'>[], pageCount: number): void {
  if (boxes.length > MOST_BOXES) throw new ToolError(s.tooManyBoxes(MOST_BOXES));
  for (const box of boxes) {
    if (!Number.isInteger(box.page) || box.page < 1 || box.page > pageCount) {
      throw new ToolError(s.noSuchPage(box.page, pageCount));
    }
  }
}

export type PixelRect = { x: number; y: number; width: number; height: number };

/**
 * The whole pixels each mark covers on a page drawn `pixels` large. Every edge
 * is moved outwards, so no sliver of what is under a box is left showing.
 */
export function redactionRects(marks: readonly Mark[], pixels: Size): PixelRect[] {
  return marks
    .map((mark) => markToPixels(clampMark(mark), pixels))
    .filter((rect) => rect.width > 0 && rect.height > 0);
}

const BLACK = code`#000000`;
const WHITE = code`#ffffff`;

/** Fill and text colors for a redaction box, as `#rrggbb`. */
export function fillColors(fill: Options['fill']): { fill: string; text: string } {
  return fill === 'white' ? { fill: WHITE, text: BLACK } : { fill: BLACK, text: WHITE };
}

/** The label as it is painted: one line, trimmed, at most 24 characters. */
export function cleanLabel(label: string): string {
  return [...label.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim()].slice(0, 24).join('');
}

/**
 * The size, in pixels, a label is painted at inside a box, or null when the
 * box is too small to hold it legibly. `widthAt(1)` is the label's width at a
 * font size of one pixel.
 */
export function labelSize(rect: PixelRect, widthPerPixel: number, dpi: number): number | null {
  if (!(widthPerPixel > 0)) return null;
  // Never taller than 60% of the box, never wider than 90% of it, 14 points at most.
  const most = (14 * dpi) / 72;
  const size = Math.min(rect.height * 0.6, (rect.width * 0.9) / widthPerPixel, most);
  // Under 5 points it is noise, not a label.
  return size >= (5 * dpi) / 72 ? size : null;
}

/** "Statement.PDF" to "Statement-redacted.pdf". */
export function redactedName(original: string): string {
  return pdfFileName(original, s.suffix);
}

/* ------------------------------------------------------------------------ */
/* Writing the redacted PDF                                                  */
/* ------------------------------------------------------------------------ */

/** One flattened page: a JPEG that fills a page of the size the original was shown at. */
export type PageImage = {
  /** One-based. */
  page: number;
  /** Points, as shown: the crop box turned by the page's rotation. */
  width: number;
  height: number;
  jpeg: Uint8Array;
};

/**
 * Which of the pages that are to be kept cannot be: a page whose drawing
 * instructions cannot be read in full cannot be checked for parts of other
 * pages, so the tool flattens it instead. Pages are one-based.
 */
export async function unverifiablePages(
  data: Uint8Array | ArrayBuffer,
  keep: readonly number[],
): Promise<number[]> {
  const document = await openPdf(data);
  const lib = await import('pdf-lib');
  const pruner = createPruner(lib, document.context);
  const pages = document.getPages();
  const failed: number[] = [];
  for (const number of keep) {
    const page = pages[number - 1];
    if (!page) continue;
    try {
      pruner.prune(page.node);
    } catch (error) {
      if (!(error instanceof Unverifiable)) throw error;
      failed.push(number);
    }
  }
  return failed;
}

/** What a kept page may carry that describes it or the program that made it. */
const PAGE_PRIVATE = [code`Metadata`, code`PieceInfo`, code`LastModified`, code`Thumb`];

export type RedactResult = {
  bytes: Uint8Array<ArrayBuffer>;
  pageCount: number;
  /** Pages saved as pictures. */
  flattened: number;
  /** Pages copied as they were. */
  kept: number;
};

/**
 * Builds the redacted PDF: a new document holding, in the original order, a
 * picture for every page in `images` and a copy of every other page.
 *
 * Nothing of a flattened page but its picture is in the result. The original
 * is never edited in place (a PDF writer keeps what it no longer points at);
 * the kept pages are copied into an empty document, each with its resources
 * cut down to what it draws, so a picture or form that only a redacted page
 * used does not ride along in a shared list. Links to pages that are now
 * pictures are dropped; bookmarks, attachments, document scripts and the
 * structure tree are not copied at all. With every page flattened the source
 * is not even opened: the result is pictures and nothing else.
 */
export async function buildRedacted(
  data: Uint8Array | ArrayBuffer | null,
  pageCount: number,
  images: readonly PageImage[],
  options: Pick<Options, 'stripMetadata'>,
  hooks: { signal?: AbortSignal } = {},
): Promise<RedactResult> {
  const byPage = new Map<number, PageImage>();
  for (const image of images) {
    if (!Number.isInteger(image.page) || image.page < 1 || image.page > pageCount) {
      throw new ToolError(s.noSuchPage(image.page, pageCount));
    }
    const usable =
      Number.isFinite(image.width) &&
      Number.isFinite(image.height) &&
      image.width > 0 &&
      image.height > 0 &&
      image.jpeg.length > 0;
    if (!usable) throw new ToolError(s.badPicture(image.page));
    byPage.set(image.page, image);
  }
  if (byPage.size === 0) {
    throw new ToolError(s.nothingToRedact, { detail: s.nothingToRedactDetail });
  }
  const lib = await import('pdf-lib');
  hooks.signal?.throwIfAborted();

  const kept: number[] = [];
  for (let number = 1; number <= pageCount; number += 1) {
    if (!byPage.has(number)) kept.push(number);
  }

  let target: Awaited<ReturnType<typeof lib.PDFDocument.create>>;
  if (kept.length === 0) {
    target = await lib.PDFDocument.create({ updateMetadata: false });
  } else {
    if (!data) throw new ToolError(s.missingPage(kept[0] ?? 1));
    const source = await openPdf(data);
    hooks.signal?.throwIfAborted();
    if (source.getPageCount() !== pageCount) {
      throw new ToolError(s.noSuchPage(pageCount, source.getPageCount()));
    }
    const pruner = createPruner(lib, source.context, { stripMetadata: options.stripMetadata });
    const pages = source.getPages();
    for (const number of kept) {
      const page = pages[number - 1];
      if (!page) throw new ToolError(s.noSuchPage(number, pageCount));
      try {
        pruner.prune(page.node);
      } catch (error) {
        if (!(error instanceof Unverifiable)) throw error;
        throw new ToolError(s.cannotVerify(number), { detail: s.cannotVerifyDetail });
      }
      if (options.stripMetadata) {
        for (const key of PAGE_PRIVATE) page.node.delete(lib.PDFName.of(key));
      }
    }
    hooks.signal?.throwIfAborted();
    target = await assemblePages(
      kept.map((number) => ({ document: source, index: number - 1 })),
      { signal: hooks.signal },
    );
  }

  // Kept pages are in place in ascending order, so each picture goes in at its own number.
  for (const number of [...byPage.keys()].sort((a, b) => a - b)) {
    hooks.signal?.throwIfAborted();
    const image = byPage.get(number);
    if (!image) continue;
    const page = target.insertPage(number - 1, [image.width, image.height]);
    const picture = await target.embedJpg(image.jpeg);
    page.drawImage(picture, { x: 0, y: 0, width: image.width, height: image.height });
  }

  if (options.stripMetadata) {
    const info = target.context.lookup(target.context.trailerInfo.Info);
    if (info instanceof lib.PDFDict) {
      for (const [key] of info.entries()) info.delete(key);
    }
  }
  hooks.signal?.throwIfAborted();
  return {
    bytes: await savePdf(target),
    pageCount: target.getPageCount(),
    flattened: byPage.size,
    kept: kept.length,
  };
}
