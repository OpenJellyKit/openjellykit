import { normalizeRotation, pdfFileName } from '@/engines/pdf-pages';
import {
  cleanStampText,
  toPageSpace,
  viewSize,
  type Box,
  type InvisibleWord,
} from '@/engines/pdf-text-overlay';
import type { PDFDocument } from 'pdf-lib';
import { ToolError } from '@/lib/errors';
import { MAX_CANVAS_SIDE } from '@/lib/files';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Pages are drawn for the recogniser at this resolution when they fit the budget below. */
export const TARGET_DPI = 300;
/**
 * The most pixels one page is drawn with: just under the 16.7 million an
 * iPhone allows a canvas. An A4 or letter page at 300 DPI uses about 8.7
 * million; an A3 page comes down to about 280 DPI.
 */
export const MAX_RENDER_PIXELS = 16_000_000;
/** Below this, ordinary text is too small to recognise: such a page is refused, not guessed at. */
export const MIN_DPI = 50;
/** The most pages one run reads. Recognition takes seconds a page, so more is better split. */
export const MAX_PAGES = 200;
/** A page whose text layer holds at least this many letters or digits already has text. */
export const TEXT_LAYER_MIN_CHARACTERS = 20;
/** Recogniser output past this many words on one page is ignored (a real page has a few thousand). */
export const MAX_WORDS_PER_PAGE = 20_000;
/** A line's baseline steeper than this is not trusted: words then run level. */
const MAX_SKEW_DEGREES = 20;
/** Without a baseline, it is put this share of the line's height above the line's bottom. */
const FALLBACK_DESCENT = 0.22;
/** The gap to the next word counts as a space up to this many line heights; beyond, it is a column gap. */
const MAX_SPACE_HEIGHTS = 3;

const RADIANS = Math.PI / 180;
const CM_PER_POINT = 2.54 / 72;

/** A rectangle on the drawn page image, in pixels, origin at the top left, y down. */
export type PixelBox = { x0: number; y0: number; x1: number; y1: number };
export type OcrWord = { text: string; box: PixelBox };
/** A recognised line: its box, its baseline as two points, if known, and its words. */
export type OcrLine = { box: PixelBox; baseline: PixelBox | null; words: OcrWord[] };
export type ImageSize = { width: number; height: number };

/**
 * How a drawn page image relates to the page: the visible area in the page's
 * own coordinates (points, y up), the page's clockwise rotation, and pixels per
 * point. The image shows the visible area as a reader displays it.
 */
export type PageView = { box: Box; rotation: number; scale: number };

export type RenderPlan = { scale: number; dpi: number; width: number; height: number };

/**
 * The resolution to draw a page at, from its displayed size in points:
 * `TARGET_DPI`, or less when that would exceed the pixel budget or the
 * longest side a canvas can have. A page that would come out below `MIN_DPI`
 * is refused in words, as is a page with no usable size.
 */
export function renderPlan(width: number, height: number, pageNumber: number): RenderPlan {
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) {
    throw new ToolError(s.damagedPage(pageNumber));
  }
  const dpi = Math.min(
    TARGET_DPI,
    72 * Math.sqrt(MAX_RENDER_PIXELS / (width * height)),
    (72 * MAX_CANVAS_SIDE) / Math.max(width, height),
  );
  if (dpi < MIN_DPI) {
    throw new ToolError(
      s.pageTooLarge(
        pageNumber,
        formatNumber(width * CM_PER_POINT, 0),
        formatNumber(height * CM_PER_POINT, 0),
      ),
      { detail: s.pageTooLargeHelp },
    );
  }
  const scale = dpi / 72;
  return {
    scale,
    dpi,
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

/** Refuses a document with more pages than one run reads. */
export function checkPageCount(count: number): void {
  if (count > MAX_PAGES) {
    throw new ToolError(s.tooManyPages(count, MAX_PAGES), { detail: s.tooManyPagesHelp });
  }
}

/** Letters and digits in the strings of a page's text layer. Spaces and punctuation do not count. */
export function textLayerCharacters(strings: Iterable<string>): number {
  let count = 0;
  for (const text of strings) count += text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  return count;
}

export function hasTextLayer(characters: number): boolean {
  return characters >= TEXT_LAYER_MIN_CHARACTERS;
}

/**
 * Which pages to read (zero-based) and which to leave, from the letters and
 * digits each page's text layer holds. Throws when there is nothing to read.
 */
export function choosePages(
  characters: readonly number[],
  mode: Options['pagesWithText'],
): { read: number[]; kept: number[] } {
  const read: number[] = [];
  const kept: number[] = [];
  characters.forEach((count, index) => {
    if (mode === 'skip' && hasTextLayer(count)) kept.push(index);
    else read.push(index);
  });
  if (read.length === 0) {
    throw new ToolError(s.everyPageHasText, { detail: s.everyPageHasTextHelp });
  }
  return { read, kept };
}

/** pdf.js's `page.view` (two corners) as a box. */
export function viewBox(view: readonly number[]): Box {
  const [a = 0, b = 0, c = 0, d = 0] = view;
  return { x: Math.min(a, c), y: Math.min(b, d), width: Math.abs(c - a), height: Math.abs(d - b) };
}

/**
 * How the image pdf.js drew relates to the page: `view` and `rotate` are the
 * page's, `drawnWidth` is the width of the viewport it was drawn with.
 */
export function pageView(view: readonly number[], rotate: number, drawnWidth: number): PageView {
  const box = viewBox(view);
  const rotation = normalizeRotation(rotate);
  return { box, rotation, scale: drawnWidth / viewSize(box, rotation).width };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** A box from the recogniser, inside the image, or null when it is unusable or wholly outside. */
export function readBox(value: unknown, image: ImageSize): PixelBox | null {
  if (!isObject(value)) return null;
  const { x0, y0, x1, y1 } = value;
  if (![x0, y0, x1, y1].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const box = {
    x0: Math.max(0, x0 as number),
    y0: Math.max(0, y0 as number),
    x1: Math.min(image.width, x1 as number),
    y1: Math.min(image.height, y1 as number),
  };
  return box.x1 > box.x0 && box.y1 > box.y0 ? box : null;
}

function readBaseline(value: unknown): PixelBox | null {
  if (!isObject(value)) return null;
  const { x0, y0, x1, y1 } = value;
  if (![x0, y0, x1, y1].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  return (x1 as number) > (x0 as number)
    ? { x0: x0 as number, y0: y0 as number, x1: x1 as number, y1: y1 as number }
    : null;
}

function union(boxes: readonly PixelBox[]): PixelBox {
  return {
    x0: Math.min(...boxes.map((box) => box.x0)),
    y0: Math.min(...boxes.map((box) => box.y0)),
    x1: Math.max(...boxes.map((box) => box.x1)),
    y1: Math.max(...boxes.map((box) => box.y1)),
  };
}

/**
 * The lines and words of one page from what the recogniser returned
 * (`data` with `blocks`), trusting nothing: anything that is not the shape
 * expected is skipped, text is cleaned of control characters, and boxes are
 * clipped to the image or dropped when they are empty, inverted, not finite
 * or wholly outside it. Text is kept in the order the recogniser gave it,
 * right-to-left words included.
 */
export function readRecognition(data: unknown, image: ImageSize): OcrLine[] {
  const lines: OcrLine[] = [];
  let count = 0;
  if (!isObject(data)) return lines;
  for (const block of list(data.blocks)) {
    if (!isObject(block)) continue;
    for (const paragraph of list(block.paragraphs)) {
      if (!isObject(paragraph)) continue;
      for (const line of list(paragraph.lines)) {
        if (!isObject(line)) continue;
        const words: OcrWord[] = [];
        for (const word of list(line.words)) {
          if (count >= MAX_WORDS_PER_PAGE) break;
          if (!isObject(word) || typeof word.text !== 'string') continue;
          // Bidirectional marks and zero-width characters say nothing a search needs.
          const text = cleanStampText(word.text.replace(/\p{Cf}/gu, ''));
          const box = readBox(word.bbox, image);
          if (text === '' || !box) continue;
          words.push({ text, box });
          count += 1;
        }
        if (words.length === 0) continue;
        lines.push({
          box: readBox(line.bbox, image) ?? union(words.map((word) => word.box)),
          baseline: readBaseline(line.baseline),
          words,
        });
      }
    }
  }
  return lines;
}

/**
 * Where each recognised word goes in the page's own coordinates, ready for
 * the invisible text layer. A word starts at the left of its box, on its
 * line's baseline; it is as tall as its line and runs along it. Words that
 * have a neighbour a plausible space away carry a trailing space and reach to
 * that neighbour, so readers find the spaces between words.
 */
export function placeWords(lines: readonly OcrLine[], view: PageView): InvisibleWord[] {
  const placed: InvisibleWord[] = [];
  if (!(view.scale > 0 && Number.isFinite(view.scale))) return placed;
  const display = viewSize(view.box, view.rotation);
  for (const line of lines) {
    const { box, baseline } = line;
    const candidate = baseline ? (baseline.y1 - baseline.y0) / (baseline.x1 - baseline.x0) : 0;
    const level = baseline !== null && Math.abs(Math.atan(candidate)) <= MAX_SKEW_DEGREES * RADIANS;
    const slope = level ? candidate : 0;
    const cos = Math.cos(Math.atan(slope));
    const boxHeight = box.y1 - box.y0;
    // A sloping line's box is taller than its text by the rise across it.
    const height = Math.max(boxHeight - Math.abs(slope) * (box.x1 - box.x0), boxHeight / 2) * cos;
    if (!(height > 0)) continue;
    const baselineAt = (x: number): number => {
      const y =
        level && baseline
          ? baseline.y0 + slope * (x - baseline.x0)
          : box.y1 - FALLBACK_DESCENT * boxHeight;
      return Math.min(box.y1, Math.max(box.y0, y));
    };
    const angle = -Math.atan(slope) / RADIANS;
    line.words.forEach((word, index) => {
      const next = line.words[index + 1];
      let text = word.text;
      let span = word.box.x1 - word.box.x0;
      if (
        next &&
        next.box.x0 >= word.box.x1 &&
        next.box.x0 - word.box.x1 <= MAX_SPACE_HEIGHTS * boxHeight
      ) {
        text += ' ';
        span = next.box.x0 - word.box.x0;
      }
      if (!(span > 0)) return;
      const at = toPageSpace(
        {
          x: word.box.x0 / view.scale,
          y: display.height - baselineAt(word.box.x0) / view.scale,
          angle,
        },
        view.box,
        view.rotation,
      );
      placed.push({
        text,
        x: at.x,
        y: at.y,
        angle: at.angle,
        width: span / cos / view.scale,
        height: height / view.scale,
      });
    });
  }
  return placed;
}

/** One-based page numbers as short ranges: [1, 2, 3, 5] is "1–3, 5". */
export function pageList(pages: readonly number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let end = start;
  for (const page of [...sorted.slice(1), Number.NaN]) {
    if (start === undefined || end === undefined) break;
    if (page === end + 1) {
      end = page;
      continue;
    }
    parts.push(start === end ? String(start) : `${start}–${end}`);
    start = page;
    end = page;
  }
  return parts.join(', ');
}

/** The overall fraction done, with `within` (0 to 1) of the current page. */
export function overallProgress(done: number, total: number, within: number): number {
  if (!(total > 0)) return 0;
  const part = Number.isFinite(within) ? Math.min(1, Math.max(0, within)) : 0;
  return Math.min(1, (done + part) / total);
}

export type RunSummary = {
  pageCount: number;
  /** One-based numbers of the pages left alone because they already had text. */
  kept: number[];
  /** Each page read, one-based, with the words written on it. */
  read: { page: number; words: number }[];
  /** Words left out because the standard font cannot hold their characters. */
  leftOut: number;
  characters: string[];
  /** The file has a signed signature field, which rewriting it invalidates. */
  signed?: boolean;
};

/** Form fields looked at, at most, and how deep, when looking for a signature. */
const MAX_FORM_FIELDS = 10_000;
const MAX_FIELD_DEPTH = 32;

/**
 * Whether a PDF is digitally signed: a signature field (`/FT /Sig`, possibly
 * inherited from a parent) in its form holds a value. An empty signature
 * field, or SigFlags alone, is not a signature. Rewriting a signed file breaks
 * the signature, so the person is told. The field tree is walked with bounds
 * on count and depth, and each field once, so a damaged tree cannot hang it.
 */
export async function hasSignatures(document: PDFDocument): Promise<boolean> {
  const { PDFArray, PDFDict, PDFName } = await import('pdf-lib');
  const { context } = document;
  const key = (name: string) => PDFName.of(name);
  const form = context.lookup(document.catalog.get(key(code`AcroForm`)));
  if (!(form instanceof PDFDict)) return false;
  const seen = new Set<object>();
  const pending: { node: unknown; type: unknown; depth: number }[] = [];
  const queue = (list: unknown, type: unknown, depth: number) => {
    const array = context.lookup(list as never);
    if (!(array instanceof PDFArray) || depth > MAX_FIELD_DEPTH) return;
    for (let index = 0; index < array.size(); index += 1) {
      pending.push({ node: array.get(index), type, depth });
    }
  };
  queue(form.get(key(code`Fields`)), undefined, 0);
  while (pending.length > 0 && seen.size < MAX_FORM_FIELDS) {
    const { node, type, depth } = pending.pop()!;
    const field = context.lookup(node as never);
    if (!(field instanceof PDFDict) || seen.has(field)) continue;
    seen.add(field);
    const own = field.get(key(code`FT`)) ?? type;
    if (own === key(code`Sig`) && context.lookup(field.get(key(code`V`))) instanceof PDFDict) {
      return true;
    }
    queue(field.get(key(code`Kids`)), own, depth + 1);
  }
  return false;
}

/** Refuses a run that found nothing to write: the file would be the original again. */
export function checkFoundWords(summary: RunSummary): void {
  if (summary.read.every((page) => page.words === 0)) {
    if (summary.leftOut > 0) {
      throw new ToolError(
        s.nothingWritable(summary.leftOut, summary.characters.slice(0, 12).join(' ')),
        { detail: s.nothingWritableHelp },
      );
    }
    throw new ToolError(s.noWordsFound, { detail: s.noWordsFoundHelp });
  }
}

/** What happened, for the result pane. */
export function resultReadout(summary: RunSummary): Readout {
  const searchable = summary.read.filter((page) => page.words > 0);
  const empty = summary.read.filter((page) => page.words === 0).map((page) => page.page);
  const words = searchable.reduce((sum, page) => sum + page.words, 0);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.wordsAdded, value: formatNumber(words, 0) },
        { label: s.pagesRead, value: formatNumber(summary.read.length, 0) },
        { label: s.pagesKept, value: formatNumber(summary.kept.length, 0) },
      ],
    },
  ];
  if (summary.kept.length > 0) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.keptNote(pageList(summary.kept), summary.kept.length),
    });
  }
  if (empty.length > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.emptyNote(pageList(empty), empty.length) });
  }
  if (summary.leftOut > 0) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.leftOutNote(summary.leftOut, summary.characters.slice(0, 12).join(' ')),
    });
  }
  if (summary.signed) sections.push({ kind: 'note', tone: 'warn', text: s.signedNote });
  sections.push(
    { kind: 'note', tone: 'neutral', text: s.untouchedNote },
    { kind: 'note', tone: 'neutral', text: s.checkNote },
  );
  return { summary: { tone: 'ok', text: s.madeSearchable(searchable.length, words) }, sections };
}

/** "Scan.PDF" to "Scan-searchable.pdf". */
export function outputName(name: string): string {
  return pdfFileName(name, 'searchable');
}

/**
 * A one-page PDF holding nothing but a picture of the page, the way a
 * scanner writes one: for the sample and for tests. `image` is a PNG or JPEG;
 * the page is `width` by `height` points.
 */
export async function scanPdfFromImage(
  image: Uint8Array,
  width: number,
  height: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const { PDFDocument } = await import('pdf-lib');
  const document = await PDFDocument.create();
  const page = document.addPage([width, height]);
  const isPng = image[0] === 0x89 && image[1] === 0x50;
  const picture = isPng ? await document.embedPng(image) : await document.embedJpg(image);
  page.drawImage(picture, { x: 0, y: 0, width, height });
  return (await document.save()) as Uint8Array<ArrayBuffer>;
}
