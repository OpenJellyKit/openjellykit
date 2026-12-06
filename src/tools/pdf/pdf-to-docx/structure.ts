/**
 * Turning the positioned, styled strings of PDF pages into a flow of
 * paragraphs, headings, list items and images. Pure and synchronous. A PDF
 * has no paragraphs, only strings drawn at coordinates, so every step here is
 * a heuristic: right for ordinary single- and two-column documents, and
 * predictable for everything else.
 */
import { bodySize, headingLevels, type TextBlock, type TextRun } from '@/engines/pdf-text';

/** A run from the PDF's text layer, with the style its font name or flags give. */
export type StyledRun = TextRun & { bold: boolean; italic: boolean };

/** An image drawn on a page, in PDF user space (y grows upwards). */
export type PlacedImage = {
  /** Index into the list of encoded images the reader kept. */
  index: number;
  x0: number;
  x1: number;
  /** Bottom and top edges. */
  y0: number;
  y1: number;
};

export type PageContent = {
  /** One-based. */
  number: number;
  /** The page box: [left, bottom, right, top]. */
  view: readonly [number, number, number, number];
  runs: readonly StyledRun[];
  images: readonly PlacedImage[];
};

export type Span = { text: string; bold: boolean; italic: boolean };

export type ListKind = 'bullet' | 'number';

export type ParagraphBlock = {
  kind: 'paragraph';
  spans: Span[];
  /** Font size most of the paragraph is set in, in points. 0 for an empty paragraph. */
  size: number;
  /** 0 for body text, 1 to 3 for headings. */
  heading: number;
  list: ListKind | null;
  rtl: boolean;
  pageBreak: boolean;
};

export type ImageBlock = {
  kind: 'image';
  image: number;
  page: number;
  /** Size on the page, in points. */
  width: number;
  height: number;
  pageBreak: boolean;
};

export type Block = ParagraphBlock | ImageBlock;

export type DocumentModel = {
  blocks: Block[];
  /** Size of the first page, in points. */
  pageWidth: number;
  pageHeight: number;
  /** The size most of the text is set in. */
  bodySize: number;
  /** Characters of text found in the whole file. */
  textCharacters: number;
  /** Pages that hold images but no text: probably scanned. */
  pagesWithoutText: number[];
  /** Pages read as two columns. */
  twoColumnPages: number[];
};

export type StructureOptions = { headings: boolean; pageBreaks: boolean; images: boolean };

// ---------------------------------------------------------------------------
// Fonts

const SUBSET_PREFIX = /^[A-Z]{6}\+/;
const BOLD_WORDS = new Set([
  'bold',
  'black',
  'heavy',
  'semibold',
  'demibold',
  'demi',
  'extrabold',
  'ultrabold',
  'extrablack',
  'ultrablack',
  'bd',
  'blk',
  'hv',
  '600',
  '700',
  '800',
  '900',
]);
const ITALIC_WORDS = new Set([
  'italic',
  'oblique',
  'it',
  'ital',
  'slanted',
  'inclined',
  'kursiv',
  'obl',
]);
// TeX's Computer Modern and Latin Modern: cmbx10 is bold, cmti10 italic.
const TEX_BOLD = /^(?:cm|ec|lm|sf)?(?:bx|cmb\d)/;
const TEX_ITALIC = /^(?:cm|ec|lm)(?:ti|sl|bxti|bxsl|itt)\d/;

/**
 * Bold and italic from a font's PostScript name ("ABCDEF+Arial-BoldItalicMT")
 * and from what the PDF library already worked out. The family, the first
 * word, does not count, so a family called "Black Rose" is not bold.
 */
export function fontStyle(
  name: unknown,
  known: { bold?: unknown; italic?: unknown; black?: unknown } = {},
): { bold: boolean; italic: boolean } {
  let bold = known.bold === true || known.black === true;
  let italic = known.italic === true;
  if (typeof name === 'string' && name !== '') {
    const bare = name.replace(SUBSET_PREFIX, '');
    const words = bare
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word !== '');
    const first = words[0] ?? '';
    if (TEX_BOLD.test(first)) bold = true;
    if (TEX_ITALIC.test(first)) italic = true;
    for (const word of words.slice(1)) {
      if (BOLD_WORDS.has(word) || word.startsWith('bold')) bold = true;
      if (ITALIC_WORDS.has(word) || word.endsWith('italic') || word.endsWith('oblique')) {
        italic = true;
      }
    }
  }
  return { bold, italic };
}

// ---------------------------------------------------------------------------
// Text

// Characters XML 1.0 forbids (C0 controls other than tab, line feed and
// carriage return; U+FFFE and U+FFFF; lone surrogate halves), and the C1
// controls, which no word processor shows.
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f￾￿]|\p{Cs}/gu;
const LINE_SPACE = /[\t\n\r]/g;

/** Text that is safe to write into a document: nothing XML forbids, no line breaks. */
export function cleanText(text: string): string {
  return text.replace(FORBIDDEN, '').replace(LINE_SPACE, ' ');
}

function finite(value: number): boolean {
  return Number.isFinite(value);
}

/** Runs worth laying out: visible text at a real position and a real size. */
export function usableRuns(runs: readonly StyledRun[]): StyledRun[] {
  const usable: StyledRun[] = [];
  for (const run of runs) {
    if (typeof run.text !== 'string') continue;
    const text = cleanText(run.text);
    if (text.trim() === '') continue;
    if (!finite(run.x) || !finite(run.y) || !finite(run.size)) continue;
    if (run.size < 0.5 || run.size > 5000) continue;
    const width =
      finite(run.width) && run.width > 0 ? run.width : [...text].length * run.size * 0.5;
    usable.push({ ...run, text, width, bold: run.bold === true, italic: run.italic === true });
  }
  return usable;
}

// ---------------------------------------------------------------------------
// Lines

type Segment = { runs: StyledRun[]; x0: number; x1: number; chars: number };
type Group = { y: number; size: number; runs: StyledRun[] };

export type Line = {
  spans: Span[];
  text: string;
  x0: number;
  x1: number;
  y: number;
  size: number;
  rtl: boolean;
  /** 0 or 1 in a two-column page; -1 when the line spans both columns. */
  column: number;
  allBold: boolean;
};

/** Horizontal runs grouped by baseline, top of the page first. */
function baselineGroups(runs: readonly StyledRun[]): Group[] {
  const sorted = [...runs].sort((p, q) => q.y - p.y || p.x - q.x);
  const groups: Group[] = [];
  for (const run of sorted) {
    const last = groups.at(-1);
    if (last && Math.abs(last.y - run.y) <= Math.max(last.size, run.size) * 0.45) {
      last.runs.push(run);
      last.size = Math.max(last.size, run.size);
    } else {
      groups.push({ y: run.y, size: run.size, runs: [run] });
    }
  }
  return groups;
}

/** A line's runs split where a gap is too wide to be a space between words. */
function segmentsOf(group: Group): Segment[] {
  const ordered = [...group.runs].sort((p, q) => p.x - q.x);
  const segments: Segment[] = [];
  let current: Segment | null = null;
  for (const run of ordered) {
    const end = run.x + run.width;
    if (current && run.x - current.x1 <= group.size * 1.5) {
      current.runs.push(run);
      current.x1 = Math.max(current.x1, end);
      current.chars += run.text.length;
    } else {
      current = { runs: [run], x0: run.x, x1: end, chars: run.text.length };
      segments.push(current);
    }
  }
  return segments;
}

const GUTTER_BINS = 200;

/**
 * The x position of the gutter of a two-column page, or null for one column.
 * The gutter is the vertical strip in the middle half of the text that the
 * fewest pieces of text cross; the page counts as two columns when at least
 * three pieces sit wholly on each side of it, each side holds at least a fifth
 * of the text, and few pieces (headings, titles) cross it. Linear in the
 * number of segments.
 */
export function findGutter(
  segments: readonly { x0: number; x1: number; chars: number }[],
): number | null {
  if (segments.length < 6) return null;
  let min = Infinity;
  let max = -Infinity;
  let total = 0;
  for (const segment of segments) {
    min = Math.min(min, segment.x0);
    max = Math.max(max, segment.x1);
    total += segment.chars;
  }
  const width = max - min;
  if (!(width >= 60) || total === 0) return null;
  const from = min + width * 0.25;
  const step = (width * 0.5) / GUTTER_BINS;
  const diff = new Int32Array(GUTTER_BINS + 1);
  for (const segment of segments) {
    const first = Math.max(0, Math.ceil((segment.x0 - from) / step - 0.5));
    const last = Math.min(GUTTER_BINS - 1, Math.floor((segment.x1 - from) / step - 0.5));
    if (first > last) continue;
    diff[first] = (diff[first] ?? 0) + 1;
    diff[last + 1] = (diff[last + 1] ?? 0) - 1;
  }
  const crossing = new Int32Array(GUTTER_BINS);
  let running = 0;
  let least = Infinity;
  for (let bin = 0; bin < GUTTER_BINS; bin += 1) {
    running += diff[bin] ?? 0;
    crossing[bin] = running;
    least = Math.min(least, running);
  }
  // The widest stretch of least-crossed bins is the gutter; take its middle.
  let bestStart = 0;
  let bestLength = 0;
  let runStart = -1;
  for (let bin = 0; bin <= GUTTER_BINS; bin += 1) {
    if (bin < GUTTER_BINS && crossing[bin] === least) {
      if (runStart < 0) runStart = bin;
    } else if (runStart >= 0) {
      if (bin - runStart > bestLength) {
        bestStart = runStart;
        bestLength = bin - runStart;
      }
      runStart = -1;
    }
  }
  const gutter = from + (bestStart + bestLength / 2) * step;
  let left = 0;
  let right = 0;
  let leftChars = 0;
  let rightChars = 0;
  let across = 0;
  for (const segment of segments) {
    if (segment.x1 <= gutter) {
      left += 1;
      leftChars += segment.chars;
    } else if (segment.x0 >= gutter) {
      right += 1;
      rightChars += segment.chars;
    } else {
      across += 1;
    }
  }
  const enough = left >= 3 && right >= 3;
  const balanced = leftChars >= total * 0.2 && rightChars >= total * 0.2;
  const clear = across <= Math.max(1, (left + right) * 0.15);
  return enough && balanced && clear ? gutter : null;
}

/** The size most of the characters are set in. */
function dominantSize(runs: readonly { text: string; size: number }[]): number {
  const weights = new Map<number, number>();
  for (const run of runs) weights.set(run.size, (weights.get(run.size) ?? 0) + run.text.length);
  let best = 0;
  let bestWeight = -1;
  for (const [size, weight] of weights) {
    if (weight > bestWeight) {
      best = size;
      bestWeight = weight;
    }
  }
  return best;
}

/**
 * A span while it is built: its pieces, joined once when it is done, and its
 * last characters. Reading the end of a string grown piece by piece makes the
 * engine copy all of it, so a paragraph of many lines would be copied once per
 * line; the end is kept beside it instead.
 */
type Draft = { parts: string[]; tail: string; bold: boolean; italic: boolean };

/** Appends text to a list of spans, merging equal styles and collapsing spaces. */
function appendSpan(spans: Draft[], text: string, bold: boolean, italic: boolean): void {
  let piece = text.replace(/\s+/gu, ' ');
  const last = spans.at(-1);
  if (!last || last.tail.endsWith(' ')) piece = piece.replace(/^ /, '');
  if (piece === '') return;
  if (last && last.bold === bold && last.italic === italic) {
    last.parts.push(piece);
    last.tail = (last.tail + piece).slice(-JOIN_TAIL);
  } else {
    spans.push({ parts: [piece], tail: piece.slice(-JOIN_TAIL), bold, italic });
  }
}

/** Removes `count` characters from the end of a span. */
function dropEnd(span: Draft, count: number): void {
  let left = count;
  while (left > 0 && span.parts.length > 0) {
    const last = span.parts.at(-1) ?? '';
    if (last.length <= left) {
      span.parts.pop();
      left -= last.length;
    } else {
      span.parts[span.parts.length - 1] = last.slice(0, -left);
      left = 0;
    }
  }
  span.tail = span.tail.slice(0, -count);
}

/** The spans as text, each joined once. */
function finish(spans: readonly Draft[]): Span[] {
  return spans.map(({ parts, bold, italic }) => ({ text: parts.join(''), bold, italic }));
}

function toDrafts(spans: readonly Span[]): Draft[] {
  return spans.map(({ text, bold, italic }) => ({
    parts: [text],
    tail: text.slice(-JOIN_TAIL),
    bold,
    italic,
  }));
}

/** The last character of a list of spans. */
function lastCharacter(spans: readonly Draft[]): string {
  for (let index = spans.length - 1; index >= 0; index -= 1) {
    const tail = spans[index]?.tail ?? '';
    if (tail !== '') return tail.slice(-1);
  }
  return '';
}

/** A space between two pieces of text: styled only with what both share. */
function appendSpace(spans: Draft[], before: Omit<Span, 'text'>, after: Omit<Span, 'text'>): void {
  appendSpan(spans, ' ', before.bold && after.bold, before.italic && after.italic);
}

function trimSpans(spans: Span[]): Span[] {
  const last = spans.at(-1);
  if (last) last.text = last.text.replace(/ $/, '');
  return spans.filter((span) => span.text !== '');
}

/** One line from runs on a baseline: ordered, spaced, styled. */
export function buildLine(runs: readonly StyledRun[], column = 0): Line | null {
  if (runs.length === 0) return null;
  const size = dominantSize(runs);
  let rtlChars = 0;
  let allChars = 0;
  for (const run of runs) {
    allChars += run.text.length;
    if (run.rtl) rtlChars += run.text.length;
  }
  const rtl = rtlChars * 2 > allChars;
  const ordered = [...runs].sort((p, q) => (rtl ? q.x - p.x : p.x - q.x));
  const spans: Draft[] = [];
  let previous: StyledRun | null = null;
  for (const run of ordered) {
    if (previous) {
      // Fake bold draws the same string twice, a hair apart.
      if (run.text === previous.text && Math.abs(run.x - previous.x) < size * 0.2) continue;
      const gap = rtl ? previous.x - (run.x + run.width) : run.x - (previous.x + previous.width);
      if (gap > size * 0.15) appendSpace(spans, previous, run);
    }
    appendSpan(spans, run.text, run.bold, run.italic);
    previous = run;
  }
  const trimmed = trimSpans(finish(spans));
  if (trimmed.length === 0) return null;
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const run of runs) {
    x0 = Math.min(x0, run.x);
    x1 = Math.max(x1, run.x + run.width);
  }
  return {
    spans: trimmed,
    text: trimmed.map((span) => span.text).join(''),
    x0,
    x1,
    y: runs.reduce((top, run) => Math.max(top, run.y), -Infinity),
    size,
    rtl,
    column,
    allBold: trimmed.every((span) => span.bold || span.text.trim() === ''),
  };
}

/** Lines of a page, with the gutter used to split them (null: one column). */
export function pageLines(runs: readonly StyledRun[]): { lines: Line[]; gutter: number | null } {
  const groups = baselineGroups(runs);
  const perGroup = groups.map(segmentsOf);
  const gutter = findGutter(perGroup.flat());
  const lines: Line[] = [];
  for (const segments of perGroup) {
    const byColumn = new Map<number, StyledRun[]>();
    for (const segment of segments) {
      const column = gutter === null ? 0 : segment.x1 <= gutter ? 0 : segment.x0 >= gutter ? 1 : -1;
      const list = byColumn.get(column) ?? [];
      list.push(...segment.runs);
      byColumn.set(column, list);
    }
    for (const [column, columnRuns] of [...byColumn].sort((p, q) => p[0] - q[0])) {
      const line = buildLine(columnRuns, column);
      if (line) lines.push(line);
    }
  }
  return { lines, gutter };
}

// ---------------------------------------------------------------------------
// Reading order

type Item =
  | { kind: 'line'; line: Line; key: number; column: number }
  | { kind: 'image'; image: PlacedImage; key: number; column: number };

/**
 * Items top to bottom. On a two-column page the left column is read before
 * the right one, band by band: anything that crosses the gutter (a title, a
 * wide figure) closes a band and is read where it stands.
 */
export function readingOrder<T extends { key: number; column: number }>(
  items: readonly T[],
  twoColumns: boolean,
): T[] {
  const sorted = [...items].sort((p, q) => q.key - p.key);
  if (!twoColumns) return sorted;
  const ordered: T[] = [];
  let left: T[] = [];
  let right: T[] = [];
  const flush = () => {
    ordered.push(...left, ...right);
    left = [];
    right = [];
  };
  for (const item of sorted) {
    if (item.column === 0) left.push(item);
    else if (item.column === 1) right.push(item);
    else {
      flush();
      ordered.push(item);
    }
  }
  flush();
  return ordered;
}

// ---------------------------------------------------------------------------
// Paragraphs

const BULLET = /^[•◦▪▫‣⁃●○■□►▸▶➢➤✓✔·]\s*(?=\S)/u;
const DASH_BULLET = /^[-–—*]\s+(?=\S)/u;
const NUMBERED =
  /^(?:\(?\d{1,3}[.)]|\(\d{1,3}\)|\(?[a-z][.)]|\((?:i|ii|iii|iv|v|vi|vii|viii|ix|x)\)|(?:i|ii|iii|iv|v|vi|vii|viii|ix|x)[.)])\s+(?=\S)/u;
const SENTENCE_END = /[.!?:;。！？…"”’)\]]$/u;
const PAGE_NUMBER = /^[-–—([]?\s*\d{1,4}\s*[-–—)\]]?$/u;

/** The list marker a line starts with, if any, and whether a list may start here. */
export function listMarker(
  text: string,
  afterBreak: boolean,
): { kind: ListKind; length: number } | null {
  const bullet = BULLET.exec(text);
  if (bullet) return { kind: 'bullet', length: bullet[0].length };
  if (!afterBreak) return null;
  const dash = DASH_BULLET.exec(text);
  if (dash) return { kind: 'bullet', length: dash[0].length };
  const numbered = NUMBERED.exec(text);
  if (numbered) return { kind: 'number', length: numbered[0].length };
  return null;
}

// Prefixes written with a hyphen whatever the line breaks: "self-made", "well-known".
const KEEP_HYPHEN_AFTER = new Set(['self', 'well', 'ex', 'all', 'half', 'cross', 'non', 'semi']);
const HYPHEN_END = /(\p{L}+)[-‐]$/u;
const DASH_END = /\S[-‐‑–—]$/u;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const JOIN_TAIL = 64;

/**
 * How two lines of one paragraph meet: the text to remove from the end of the
 * first (a hyphen that only split a word) and whether a space goes between.
 *
 * - A soft hyphen always goes.
 * - A hyphen after a word of two or more letters goes when the next line
 *   starts in lower case ("conver-" "sion"), unless the word is a prefix that
 *   keeps its hyphen ("self-", "well-") or already holds a hyphen
 *   ("state-of-the-").
 * - Any other hyphen or dash stays, with no space: "Jean-" "Paul",
 *   "COVID-" "19", "1990–" "2000".
 * - Lines of Chinese, Japanese or Korean meet without a space.
 */
export function lineJoin(whole: string, after: string): { drop: number; space: boolean } {
  if (whole.endsWith('­')) return { drop: 1, space: false };
  // Only the end matters. Matching the patterns against all of a long
  // paragraph, or a line with no spaces, would take time growing with the
  // square of its length.
  const before = whole.slice(-JOIN_TAIL);
  const hyphen = HYPHEN_END.exec(before);
  if (hyphen && /^\p{Ll}/u.test(after)) {
    const word = hyphen[1] ?? '';
    const start = before.length - word.length - 1;
    const joined = start > 0 && /[-‐]/u.test(before.charAt(start - 1));
    if (word.length >= 2 && !KEEP_HYPHEN_AFTER.has(word.toLowerCase()) && !joined) {
      return { drop: 1, space: false };
    }
    return { drop: 0, space: false };
  }
  if (DASH_END.test(before)) return { drop: 0, space: false };
  const last = before.slice(-2);
  if (CJK.test(last) && CJK.test(after.slice(0, 2))) return { drop: 0, space: false };
  return { drop: 0, space: true };
}

type Paragraph = {
  lines: Line[];
  spans: Draft[];
  list: ListKind | null;
  column: number;
};

function spansText(spans: readonly Span[]): string {
  return spans.map((span) => span.text).join('');
}

function draftsText(spans: readonly Draft[]): string {
  return spans.map((span) => span.parts.join('')).join('');
}

function addLine(paragraph: Paragraph, line: Line): void {
  const before = paragraph.spans.at(-1);
  const first = line.spans[0];
  if (before && first) {
    const { drop, space } = lineJoin(before.tail, first.text);
    if (drop > 0) dropEnd(before, drop);
    if (space) appendSpace(paragraph.spans, before, first);
  }
  for (const span of line.spans) appendSpan(paragraph.spans, span.text, span.bold, span.italic);
  paragraph.lines.push(line);
}

function similarSize(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(a, b) * 0.1;
}

type ColumnBox = { left: number; right: number };

function columnBoxes(lines: readonly Line[]): Map<number, ColumnBox> {
  const boxes = new Map<number, ColumnBox>();
  for (const line of lines) {
    const box = boxes.get(line.column);
    if (box) {
      box.left = Math.min(box.left, line.x0);
      box.right = Math.max(box.right, line.x1);
    } else boxes.set(line.column, { left: line.x0, right: line.x1 });
  }
  return boxes;
}

/** Whether `line` starts a new paragraph after `previous` in `paragraph`. */
function startsParagraph(
  paragraph: Paragraph,
  previous: Line,
  line: Line,
  box: ColumnBox,
): boolean {
  if (previous.column !== line.column) return true;
  if (!similarSize(previous.size, line.size)) return true;
  const drop = previous.y - line.y;
  if (!(drop > 0) || drop > Math.max(previous.size, line.size) * 1.7) return true;
  if (previous.allBold !== line.allBold) return true;
  if (previous.rtl !== line.rtl) return true;
  const ended = SENTENCE_END.test(previous.text);
  if (listMarker(line.text, ended)) return true;
  const width = box.right - box.left;
  const shortBy = line.rtl ? previous.x0 - box.left : box.right - previous.x1;
  if (ended && shortBy > Math.max(line.size * 4, width * 0.2)) return true;
  const firstLine = paragraph.lines[0];
  if (paragraph.list !== null && firstLine) {
    // A wrapped list item is indented past its marker.
    return line.rtl
      ? line.x1 > firstLine.x1 - line.size * 0.5
      : line.x0 < firstLine.x0 + line.size * 0.5;
  }
  if (!line.rtl) {
    const indent = line.x0 - box.left;
    const previousIndent = previous.x0 - box.left;
    if (indent > line.size && previousIndent < line.size * 0.5) return true;
  }
  return false;
}

function newParagraph(line: Line): Paragraph {
  const marker = listMarker(line.text, true);
  const paragraph: Paragraph = {
    lines: [],
    spans: [],
    list: marker?.kind ?? null,
    column: line.column,
  };
  if (marker?.kind === 'bullet') {
    // Drop the bullet: the document draws its own.
    let remove = marker.length;
    const spans = line.spans.map((span) => ({ ...span }));
    for (const span of spans) {
      const cut = Math.min(remove, span.text.length);
      span.text = span.text.slice(cut);
      remove -= cut;
      if (remove === 0) break;
    }
    paragraph.spans = [];
    for (const span of spans) appendSpan(paragraph.spans, span.text, span.bold, span.italic);
    paragraph.lines.push(line);
    return paragraph;
  }
  addLine(paragraph, line);
  return paragraph;
}

type PageFlow = (
  { kind: 'paragraph'; paragraph: Paragraph } | { kind: 'image'; image: PlacedImage }
)[];

function isPageNumber(line: Line, view: PageContent['view']): boolean {
  if (!PAGE_NUMBER.test(line.text.trim())) return false;
  const [, bottom, , top] = view;
  const height = top - bottom;
  if (!(height > 0)) return false;
  return line.y < bottom + height * 0.12 || line.y > top - height * 0.12;
}

/** One page as paragraphs and images, in reading order. */
export function pageFlow(page: PageContent): { flow: PageFlow; twoColumns: boolean } {
  const runs = usableRuns(page.runs);
  const horizontal = runs.filter((run) => run.horizontal);
  const rotated = runs.filter((run) => !run.horizontal);
  const { lines, gutter } = pageLines(horizontal);
  const items: Item[] = lines.map((line) => ({
    kind: 'line',
    line,
    key: line.y + line.size * 0.75,
    column: line.column,
  }));
  for (const image of page.images) {
    const column = gutter === null ? 0 : image.x1 <= gutter ? 0 : image.x0 >= gutter ? 1 : -1;
    items.push({ kind: 'image', image, key: image.y1, column });
  }
  const ordered = readingOrder(items, gutter !== null);
  // A lone number at the very top or bottom of the page is its page number.
  const firstLine = ordered.findIndex((item) => item.kind === 'line');
  const lastLine = ordered.findLastIndex((item) => item.kind === 'line');
  const kept = ordered.filter(
    (item, index) =>
      !(
        item.kind === 'line' &&
        (index === firstLine || index === lastLine) &&
        lines.length > 1 &&
        isPageNumber(item.line, page.view)
      ),
  );
  const boxes = columnBoxes(lines);
  const flow: PageFlow = [];
  let current: Paragraph | null = null;
  let previous: Line | null = null;
  for (const item of kept) {
    if (item.kind === 'image') {
      flow.push({ kind: 'image', image: item.image });
      current = null;
      previous = null;
      continue;
    }
    const { line } = item;
    const box = boxes.get(line.column) ?? { left: line.x0, right: line.x1 };
    if (current && previous && !startsParagraph(current, previous, line, box)) {
      addLine(current, line);
    } else {
      current = newParagraph(line);
      flow.push({ kind: 'paragraph', paragraph: current });
    }
    previous = line;
  }
  // Rotated text (a margin note, a stamp) is kept, after the page's own text.
  if (rotated.length > 0) {
    const spans: Draft[] = [];
    for (const run of rotated) {
      if (spans.length > 0) appendSpan(spans, ' ', run.bold, run.italic);
      appendSpan(spans, run.text, run.bold, run.italic);
    }
    const trimmed = trimSpans(finish(spans));
    if (trimmed.length > 0) {
      const size = dominantSize(rotated);
      const line: Line = {
        spans: trimmed,
        text: spansText(trimmed),
        x0: 0,
        x1: 0,
        y: 0,
        size,
        rtl: false,
        column: -1,
        allBold: false,
      };
      flow.push({
        kind: 'paragraph',
        paragraph: { lines: [line], spans: toDrafts(trimmed), list: null, column: -1 },
      });
    }
  }
  return { flow, twoColumns: gutter !== null };
}

// ---------------------------------------------------------------------------
// The document

function asTextBlock(paragraph: Paragraph): TextBlock {
  return {
    text: draftsText(paragraph.spans),
    size: dominantSize(paragraph.lines),
    lines: paragraph.lines.map((line) => ({
      text: line.text,
      x: line.x0,
      y: line.y,
      size: line.size,
    })),
  };
}

function pageSize(view: PageContent['view'] | undefined): { width: number; height: number } {
  const [left, bottom, right, top] = view ?? [0, 0, 612, 792];
  const width = Math.abs(right - left);
  const height = Math.abs(top - bottom);
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
    ? { width, height }
    : { width: 612, height: 792 };
}

const CONTINUES = /^\p{Ll}/u;

/**
 * The whole document as blocks: paragraphs with their headings, lists and
 * styles, images where they stand, and a page break before the first block of
 * each page (or, with page breaks off, paragraphs cut by a page end joined).
 * Heading levels are worked out across the whole document so they agree.
 */
export function buildDocument(
  pages: readonly PageContent[],
  options: StructureOptions,
): DocumentModel {
  const flows = pages.map((page) => pageFlow(options.images ? page : { ...page, images: [] }));
  const paragraphs = flows.flatMap(({ flow }) =>
    flow.flatMap((entry) => (entry.kind === 'paragraph' ? [entry.paragraph] : [])),
  );
  const textBlocks = paragraphs.map(asTextBlock);
  const levels = options.headings ? headingLevels(textBlocks) : textBlocks.map(() => 0);
  const levelOf = new Map(paragraphs.map((paragraph, index) => [paragraph, levels[index] ?? 0]));
  const textOf = new Map(paragraphs.map((paragraph, index) => [paragraph, textBlocks[index]]));
  // The spans of each paragraph block, finished once every page is placed.
  const drafts = new Map<ParagraphBlock, Draft[]>();
  const body = bodySize(textBlocks);
  let textCharacters = 0;
  for (const block of textBlocks) textCharacters += block.text.length;

  const blocks: Block[] = [];
  const pagesWithoutText: number[] = [];
  const twoColumnPages: number[] = [];
  flows.forEach(({ flow, twoColumns }, pageIndex) => {
    const page = pages[pageIndex];
    const number = page?.number ?? pageIndex + 1;
    if (twoColumns) twoColumnPages.push(number);
    const hasText = flow.some((entry) => entry.kind === 'paragraph');
    if (!hasText && flow.length > 0) pagesWithoutText.push(number);
    const breakHere = pageIndex > 0 && options.pageBreaks;
    if (flow.length === 0) {
      if (breakHere) {
        blocks.push({
          kind: 'paragraph',
          spans: [],
          size: 0,
          heading: 0,
          list: null,
          rtl: false,
          pageBreak: true,
        });
      }
      return;
    }
    flow.forEach((entry, index) => {
      const pageBreak = breakHere && index === 0;
      if (entry.kind === 'image') {
        const { image } = entry;
        blocks.push({
          kind: 'image',
          image: image.index,
          page: number,
          width: Math.abs(image.x1 - image.x0),
          height: Math.abs(image.y1 - image.y0),
          pageBreak,
        });
        return;
      }
      const { paragraph } = entry;
      const heading = levelOf.get(paragraph) ?? 0;
      const size = dominantSize(paragraph.lines);
      const rtl = paragraph.lines.filter((line) => line.rtl).length * 2 > paragraph.lines.length;
      const previous = blocks.at(-1);
      const open = previous?.kind === 'paragraph' ? drafts.get(previous) : undefined;
      if (
        index === 0 &&
        pageIndex > 0 &&
        !options.pageBreaks &&
        previous?.kind === 'paragraph' &&
        previous.heading === 0 &&
        heading === 0 &&
        paragraph.list === null &&
        open !== undefined &&
        open.length > 0 &&
        similarSize(previous.size, size) &&
        !SENTENCE_END.test(lastCharacter(open)) &&
        CONTINUES.test(textOf.get(paragraph)?.text ?? '')
      ) {
        // The paragraph was only cut by the end of the page.
        const last = open.at(-1);
        const following = finish(paragraph.spans);
        const first = following[0];
        if (last && first) {
          const { drop, space } = lineJoin(last.tail, first.text);
          if (drop > 0) dropEnd(last, drop);
          if (space) appendSpace(open, last, first);
        }
        for (const span of following) appendSpan(open, span.text, span.bold, span.italic);
        return;
      }
      const block: ParagraphBlock = {
        kind: 'paragraph',
        spans: [],
        size,
        heading: paragraph.list === 'bullet' ? 0 : heading,
        list: heading > 0 && paragraph.list !== 'bullet' ? null : paragraph.list,
        rtl,
        pageBreak,
      };
      drafts.set(block, paragraph.spans);
      blocks.push(block);
    });
  });
  for (const [block, spans] of drafts) block.spans = finish(spans);
  const { width, height } = pageSize(pages[0]?.view);
  return {
    blocks,
    pageWidth: width,
    pageHeight: height,
    bodySize: body,
    textCharacters,
    pagesWithoutText: textCharacters > 0 ? pagesWithoutText : [],
    twoColumnPages,
  };
}

/** "3, 5–7, 9" for a sorted list of page numbers. */
export function pageList(pages: readonly number[]): string {
  const parts: string[] = [];
  let start: number | null = null;
  let end: number | null = null;
  const flush = () => {
    if (start === null || end === null) return;
    parts.push(
      start === end ? String(start) : end === start + 1 ? `${start}, ${end}` : `${start}–${end}`,
    );
  };
  for (const page of pages) {
    if (end !== null && page === end + 1) end = page;
    else {
      flush();
      start = page;
      end = page;
    }
  }
  flush();
  return parts.join(', ');
}
