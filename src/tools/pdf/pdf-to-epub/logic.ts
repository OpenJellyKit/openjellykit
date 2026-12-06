/**
 * The structure of the book: which lines are page furniture, how lines become
 * paragraphs again, and where chapters begin. Pure and synchronous; the EPUB
 * package itself is written in ./epub.
 */
import { groupBlocks, headingLevels, type TextLine } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** Most pages the tool reads. Stated in the FAQ. */
export const MAX_PAGES = 5000;

/** One page's lines, top first, as `layoutLines` from the pdf-text engine gives them. */
export type PageLines = { number: number; lines: TextLine[] };

/** A bookmark, resolved to a page (one-based) and, where the PDF says, a height on it. */
export type OutlineEntry = { title: string; page: number; top: number | null; depth: number };

// ---------------------------------------------------------------- text

// Characters XML 1.0 does not allow at all (controls other than tab, line feed
// and carriage return, lone surrogate halves, U+FFFE and U+FFFF), plus the C1
// controls it discourages: none of them is ever meant as text in a PDF.
const XML_UNWANTED = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f￾￿]|\p{Cs}/gu;

/** Text safe to put in XML: unwanted characters removed, runs of white space made one space. */
export function cleanText(text: string): string {
  return text
    .replace(XML_UNWANTED, '')
    .replace(/[\t\n\r ]+/g, ' ')
    .trim();
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** Escapes text for XML content or a quoted attribute. Clean it first with `cleanText`. */
export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

/** Lower case, punctuation and spacing ignored: for telling whether two titles are the same. */
export function sameWords(a: string, b: string): boolean {
  const norm = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  return norm(a) === norm(b);
}

// ---------------------------------------------------------------- page furniture

const ROMAN = /^m{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/i;
const PAGE_LABEL =
  /^[-–—([]?\s*(?:(?:page|p\.)\s*)?(\d{1,5}|[ivxlcdm]{1,12})(?:\s*(?:of|\/)\s*\d{1,5})?\s*[-–—)\]]?$/i;

/** "12", "- 12 -", "Page 12", "12 of 40", "xiv": a line that is only a page number. */
export function isPageNumber(text: string): boolean {
  const match = PAGE_LABEL.exec(text.trim());
  const core = match?.[1];
  if (!core) return false;
  return /^\d+$/.test(core) || ROMAN.test(core);
}

/** What a running header or footer keeps from page to page: its words, numbers aside. */
export function edgeKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\p{Nd}+/gu, '#')
    .replace(/\s+/gu, ' ')
    .trim();
}

const roundSize = (size: number) => Math.round(size * 2) / 2;

/** The size most characters are set in, to half a point; 0 for no text. */
export function lineBodySize(pages: readonly PageLines[]): number {
  const weights = new Map<number, number>();
  for (const page of pages) {
    for (const line of page.lines) {
      const size = roundSize(line.size);
      weights.set(size, (weights.get(size) ?? 0) + line.text.length);
    }
  }
  let best = 0;
  let bestWeight = 0;
  for (const [size, weight] of weights) {
    if (weight > bestWeight || (weight === bestWeight && size < best)) {
      best = size;
      bestWeight = weight;
    }
  }
  return best;
}

/** How many lines from each edge of a page can be furniture. */
const EDGE_DEPTH = 2;

export type Furniture = { pages: PageLines[]; dropped: number };

/**
 * Drops page numbers and running headers and footers. The rule, as the option
 * states it: walking in from the top and from the bottom of each page, at most
 * two lines each way, a line is dropped while it is only a page number, or
 * while the same words (numbers aside) stand at that edge on at least 3 pages
 * and on at least one page in five. A line set larger than the body text is
 * never dropped, so chapter titles and large chapter numbers stay.
 */
export function dropFurniture(pages: readonly PageLines[]): Furniture {
  const body = lineBodySize(pages);
  const small = (line: TextLine) => body === 0 || line.size <= body * 1.05;
  const withText = pages.filter((page) => page.lines.length > 0).length;
  const threshold = Math.max(3, Math.ceil(withText / 5));
  const counts = new Map<string, number>();
  const keyOf = (edge: 'top' | 'bottom', line: TextLine) => `${edge} ${edgeKey(line.text)}`;
  for (const page of pages) {
    const seen = new Set<string>();
    const { lines } = page;
    const edges: ['top' | 'bottom', TextLine | undefined][] = [];
    for (let i = 0; i < EDGE_DEPTH; i += 1) {
      edges.push(['top', lines[i]], ['bottom', lines[lines.length - 1 - i]]);
    }
    for (const [edge, line] of edges) {
      if (!line || !small(line)) continue;
      const key = keyOf(edge, line);
      if (seen.has(key)) continue;
      seen.add(key);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const furniture = (edge: 'top' | 'bottom', line: TextLine) =>
    small(line) &&
    (isPageNumber(line.text) ||
      (withText >= 3 && (counts.get(keyOf(edge, line)) ?? 0) >= threshold));
  let dropped = 0;
  const kept = pages.map((page) => {
    const { lines } = page;
    let first = 0;
    while (
      first < EDGE_DEPTH &&
      first < lines.length &&
      furniture('top', lines[first] as TextLine)
    ) {
      first += 1;
    }
    let end = lines.length;
    while (
      lines.length - end < EDGE_DEPTH &&
      end > first &&
      furniture('bottom', lines[end - 1] as TextLine)
    ) {
      end -= 1;
    }
    if (end === first && lines.length > 0) {
      // Every line of the page would go: pages that differ only in their
      // numbers (tickets, labels, a short form) are content, not furniture.
      // Only bare page numbers are dropped then.
      const left = lines.filter((line) => !(small(line) && isPageNumber(line.text)));
      dropped += lines.length - left.length;
      return { number: page.number, lines: left };
    }
    dropped += lines.length - (end - first);
    return { number: page.number, lines: lines.slice(first, end) };
  });
  return { pages: kept, dropped };
}

// ---------------------------------------------------------------- words split across lines

/** Words the document spells whole, and compounds it spells with a hyphen, both lower case. */
export type Vocabulary = { plain: Set<string>; compound: Set<string> };

const EDGE_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const PLAIN_WORD = /^[\p{L}\p{M}]+$/u;
const COMPOUND_WORD = /^[\p{L}\p{M}]+(?:[-‐][\p{L}\p{M}]+)+$/u;

/** Collects how the document spells its words inside lines, where no line break interferes. */
export function buildVocabulary(pages: readonly PageLines[]): Vocabulary {
  const plain = new Set<string>();
  const compound = new Set<string>();
  for (const page of pages) {
    for (const line of page.lines) {
      const tokens = line.text.split(/\s+/u);
      tokens.forEach((token, index) => {
        // A last word ending in a hyphen is the break being decided, not evidence.
        if (index === tokens.length - 1 && /[-‐­]$/u.test(token)) return;
        const word = token.replace(EDGE_PUNCTUATION, '').toLowerCase();
        if (PLAIN_WORD.test(word)) plain.add(word);
        else if (COMPOUND_WORD.test(word)) compound.add(word.replace(/‐/gu, '-'));
      });
    }
  }
  return { plain, compound };
}

/** Prefixes that keep their hyphen when nothing in the document says otherwise. */
const HYPHENATED_PREFIXES = new Set(['self', 'ex', 'all', 'half', 'well', 'quasi']);

/** Words that follow a suspended hyphen ("pre- and post-war", "Haupt- und Nebensatz"). */
const SUSPENDING = new Set(['and', 'or', 'nor', 'und', 'oder', 'et', 'ou']);

const BROKEN_WORD = /([\p{L}\p{M}]+)[-‐]$/u;
const LEADING_WORD = /^[\p{L}\p{M}]+/u;

/**
 * How the end of one line joins the start of the next. A soft hyphen is
 * always a break and goes. A hyphen after a letter, before a lower-case letter,
 * is kept when the document spells that compound with a hyphen elsewhere
 * (`well-known`), the first part is a single letter (`x-ray`) or a prefix
 * such as `self`, and removed otherwise (`inter-` + `national` gives
 * `international`). Before `and`, `or` and the like it is a suspended hyphen
 * and keeps a space (`pre- and post-war`). Before a capital or
 * a digit (`Jean-` + `Paul`, `COVID-` + `19`) the hyphen stays and no space is
 * added. An em dash joins without a space. Everything else joins with one.
 */
export function joinBreak(
  left: string,
  right: string,
  vocabulary: Vocabulary,
): { left: string; space: boolean } {
  if (/[\p{L}\p{M}]­$/u.test(left)) return { left: left.slice(0, -1), space: false };
  const broken = BROKEN_WORD.exec(left);
  if (broken) {
    const first = right.charAt(0);
    if (/\p{Lu}|\p{Lt}|\p{N}/u.test(first)) return { left, space: false };
    const rest = LEADING_WORD.exec(right)?.[0];
    if (rest && /\p{Ll}/u.test(first)) {
      const head = (broken[1] ?? '').toLowerCase();
      const tail = rest.toLowerCase();
      if (vocabulary.compound.has(`${head}-${tail}`)) return { left, space: false };
      if (vocabulary.plain.has(head + tail)) return { left: left.slice(0, -1), space: false };
      // Hyphenation never leaves one letter before the break ("x-ray").
      if (Array.from(head).length === 1) return { left, space: false };
      // A suspended hyphen: "pre- and post-war".
      if (SUSPENDING.has(tail)) return { left, space: true };
      if (HYPHENATED_PREFIXES.has(head)) return { left, space: false };
      return { left: left.slice(0, -1), space: false };
    }
  }
  if (left.endsWith('—') || right.startsWith('—')) return { left, space: false };
  return { left, space: true };
}

/** Joins a paragraph's lines into one, deciding each line break with `joinBreak`. */
export function joinLines(lines: readonly string[], vocabulary: Vocabulary): string {
  const pieces: string[] = [];
  for (const line of lines) {
    if (line === '') continue;
    const last = pieces.length - 1;
    const previous = pieces[last];
    if (previous === undefined) {
      pieces.push(line);
      continue;
    }
    // Decide on the previous line alone: an end-anchored pattern on the
    // growing paragraph would make long paragraphs quadratic.
    const joined = joinBreak(previous, line, vocabulary);
    pieces[last] = joined.left;
    pieces.push(joined.space ? ` ${line}` : line);
  }
  return pieces.join('');
}

// ---------------------------------------------------------------- paragraphs

/** A paragraph or a heading (`heading` 1 to 3; 0 for body text). */
export type Para = { heading: number; text: string; page: number; y: number; size: number };

type Draft = { heading: number; lines: string[]; page: number; y: number; size: number };

const SENTENCE_END = /[.!?:;…"”’»)\]]$/u;

function continues(previous: Draft, next: Draft): boolean {
  if (previous.heading !== 0 || next.heading !== 0) return false;
  if (Math.abs(previous.size - next.size) > Math.max(previous.size, next.size) * 0.1) return false;
  const last = previous.lines.at(-1) ?? '';
  const first = next.lines[0] ?? '';
  return !SENTENCE_END.test(last) && /^\p{Ll}/u.test(first);
}

/**
 * The document as paragraphs and headings, in reading order. Lines are grouped
 * into blocks by the pdf-text engine and heading levels agree across the whole
 * document. A paragraph that runs over a page break (its last line does not end
 * a sentence and the next page starts in lower case, at a similar size) is
 * joined back together.
 */
export function paragraphs(pages: readonly PageLines[], vocabulary: Vocabulary): Para[] {
  const perPage = pages.map((page) => groupBlocks(page.lines));
  const levels = headingLevels(perPage.flat());
  const drafts: Draft[] = [];
  let index = 0;
  perPage.forEach((blocks, pageIndex) => {
    const page = pages[pageIndex]?.number ?? pageIndex + 1;
    blocks.forEach((block, blockIndex) => {
      const heading = levels[index] ?? 0;
      index += 1;
      const lines = block.lines.map((line) => cleanText(line.text)).filter((text) => text !== '');
      if (lines.length === 0) return;
      const draft: Draft = {
        heading,
        lines,
        page,
        y: block.lines[0]?.y ?? 0,
        size: block.size,
      };
      const previous = drafts.at(-1);
      if (blockIndex === 0 && previous && continues(previous, draft)) {
        previous.lines.push(...draft.lines);
        return;
      }
      drafts.push(draft);
    });
  });
  return drafts.map((draft) => ({
    heading: draft.heading,
    text: joinLines(draft.lines, vocabulary),
    page: draft.page,
    y: draft.y,
    size: draft.size,
  }));
}

// ---------------------------------------------------------------- chapters

export type ChapterSource = 'bookmarks' | 'headings' | 'pages';

/** `titled`: the first paragraph is the chapter's title and is shown as its heading. */
export type Chapter = { title: string; paras: Para[]; titled: boolean };

const MAX_TITLE = 300;

function chapterTitle(text: string): string {
  const clean = cleanText(text);
  const characters = [...clean];
  return characters.length > MAX_TITLE ? `${characters.slice(0, MAX_TITLE - 1).join('')}…` : clean;
}

/**
 * The bookmarks that make chapters: those that point inside the document and
 * have a name, down to the shallowest depth (of the first three) that gives at
 * least two. Null when there are fewer than two. Ordered by where they point.
 */
export function chapterBookmarks(
  outline: readonly OutlineEntry[],
  pageCount: number,
): OutlineEntry[] | null {
  const usable = outline
    .filter((entry) => Number.isInteger(entry.page) && entry.page >= 1 && entry.page <= pageCount)
    .map((entry) => ({ ...entry, title: chapterTitle(entry.title) }))
    .filter((entry) => entry.title !== '');
  for (let depth = 0; depth <= 2; depth += 1) {
    const chosen = usable.filter((entry) => entry.depth <= depth);
    if (chosen.length >= 2) {
      const top = (entry: OutlineEntry) => entry.top ?? Infinity;
      return chosen
        .map((entry, order) => ({ entry, order }))
        .sort(
          (a, b) => a.entry.page - b.entry.page || top(b.entry) - top(a.entry) || a.order - b.order,
        )
        .map(({ entry }) => entry);
    }
  }
  return null;
}

function withTitles(chapters: Chapter[]): Chapter[] {
  return chapters.map((chapter) => ({
    ...chapter,
    titled:
      chapter.titled ||
      (chapter.paras[0] !== undefined && sameWords(chapter.paras[0].text, chapter.title)),
  }));
}

/**
 * Chapters that begin where each bookmark points: on its page, at the first
 * paragraph whose top line sits at or below the height the bookmark names (the
 * top of the page when it names none). Text before the first bookmark becomes
 * an opening chapter.
 */
export function splitByBookmarks(
  paras: readonly Para[],
  entries: readonly OutlineEntry[],
): Chapter[] {
  const starts: number[] = [];
  let floor = 0;
  for (const entry of entries) {
    let start = floor;
    while (start < paras.length) {
      const para = paras[start] as Para;
      if (para.page > entry.page) break;
      if (para.page === entry.page && (entry.top === null || para.y <= entry.top + 1)) break;
      start += 1;
    }
    starts.push(start);
    floor = start;
  }
  const chapters: Chapter[] = [];
  const firstStart = starts[0] ?? paras.length;
  if (firstStart > 0) {
    chapters.push({ title: s.openingPages, paras: paras.slice(0, firstStart), titled: false });
  }
  entries.forEach((entry, i) => {
    const start = starts[i] ?? paras.length;
    const end = starts[i + 1] ?? paras.length;
    chapters.push({ title: entry.title, paras: paras.slice(start, end), titled: false });
  });
  return withTitles(chapters);
}

/** The deepest heading level that starts chapters: the first of 1, 2, 3 that gives two. */
export function splitLevel(paras: readonly Para[]): number | null {
  for (let level = 1; level <= 3; level += 1) {
    let count = 0;
    for (const para of paras) {
      if (para.heading > 0 && para.heading <= level) count += 1;
      if (count >= 2) return level;
    }
  }
  return null;
}

/**
 * Chapters that begin at each heading of the split level or above. A chapter
 * that would hold nothing but its heading ("Chapter 1" set apart from "The
 * River") is joined to the next, and their titles with it.
 */
export function splitByHeadings(paras: readonly Para[], level: number): Chapter[] {
  const chapters: Chapter[] = [];
  let current: Chapter | null = null;
  for (const para of paras) {
    const starts = para.heading > 0 && para.heading <= level;
    if (starts) {
      if (
        current &&
        current.titled &&
        current.paras.every((p) => p.heading > 0 && p.heading <= level)
      ) {
        current.paras.push(para);
        current.title = chapterTitle(`${current.title}: ${para.text}`);
        continue;
      }
      current = { title: chapterTitle(para.text), paras: [para], titled: true };
      chapters.push(current);
    } else if (current) {
      current.paras.push(para);
    } else {
      current = { title: s.openingPages, paras: [para], titled: false };
      chapters.push(current);
    }
  }
  return chapters;
}

/** Chapters of `perChapter` pages each, named by the pages they cover. */
export function splitByPages(
  paras: readonly Para[],
  perChapter: number,
  pageCount: number,
): Chapter[] {
  const size = Math.max(1, Math.floor(perChapter));
  const groups = new Map<number, Para[]>();
  for (const para of paras) {
    const group = Math.floor((para.page - 1) / size);
    const list = groups.get(group);
    if (list) list.push(para);
    else groups.set(group, [para]);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([group, list]) => ({
      title: s.pageRange(group * size + 1, Math.min((group + 1) * size, Math.max(pageCount, 1))),
      paras: list,
      titled: false,
    }));
}

/** Refuses a document with no pages, or with no text on any page (almost always a scan). */
export function requireText(pages: readonly PageLines[]): void {
  if (pages.length === 0) throw new ToolError(s.noPages);
  if (pages.every((page) => page.lines.length === 0)) {
    throw new ToolError(s.noText, { detail: s.noTextHelp });
  }
}

export type Structure = {
  chapters: Chapter[];
  source: ChapterSource;
  /** Sources tried, in order, that the document did not have. */
  missing: ('bookmarks' | 'headings')[];
  /** Lines removed as page furniture. */
  dropped: number;
  /** Pages with no text at all, one-based. */
  emptyPages: number[];
};

/**
 * The whole book: furniture dropped (if asked), paragraphs rebuilt, chapters
 * from the source asked for, falling back from bookmarks to headings to pages.
 * A document with no text at all is refused: it is almost always a scan.
 */
export function bookStructure(
  pages: readonly PageLines[],
  outline: readonly OutlineEntry[],
  options: Options,
): Structure {
  requireText(pages);
  const emptyPages = pages.filter((page) => page.lines.length === 0).map((page) => page.number);
  const furniture = options.dropRunning ? dropFurniture(pages) : { pages: [...pages], dropped: 0 };
  const vocabulary = buildVocabulary(furniture.pages);
  const paras = paragraphs(furniture.pages, vocabulary);
  if (paras.length === 0) throw new ToolError(s.noText, { detail: s.noTextHelp });
  const pageCount = pages.at(-1)?.number ?? pages.length;
  const wanted = options.chapters;
  const missing: Structure['missing'] = [];
  const result = (chapters: Chapter[], source: ChapterSource): Structure => ({
    chapters,
    source,
    missing,
    dropped: furniture.dropped,
    emptyPages,
  });
  if (wanted === 'auto' || wanted === 'bookmarks') {
    const entries = chapterBookmarks(outline, pageCount);
    if (entries) return result(splitByBookmarks(paras, entries), 'bookmarks');
    if (wanted === 'bookmarks') missing.push('bookmarks');
  }
  if (wanted !== 'pages') {
    const level = splitLevel(paras);
    if (level !== null) return result(splitByHeadings(paras, level), 'headings');
    missing.push('headings');
  }
  return result(splitByPages(paras, options.pagesPerChapter, pageCount), 'pages');
}

/** "1–3, 7, 9–12": a list of page numbers as ranges. */
export function pageRanges(pages: readonly number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let previous = start;
  for (const page of [...sorted.slice(1), Infinity]) {
    if (start === undefined || previous === undefined) break;
    if (page === previous + 1) {
      previous = page;
      continue;
    }
    parts.push(start === previous ? String(start) : `${start}–${previous}`);
    start = page;
    previous = page;
  }
  return parts.join(', ');
}

/** Where a pdf.js destination array points: its page reference and, if it names one, a height. */
export function destinationTarget(dest: unknown): { ref: unknown; top: number | null } | null {
  if (!Array.isArray(dest) || dest.length === 0) return null;
  const [ref, mode, ...args] = dest as unknown[];
  const name =
    typeof mode === 'object' && mode !== null && 'name' in mode
      ? String((mode as { name: unknown }).name)
      : '';
  const number = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;
  let top: number | null = null;
  if (name === 'XYZ') top = number(args[1]);
  else if (name === 'FitH' || name === 'FitBH') top = number(args[0]);
  else if (name === 'FitR') top = number(args[3]);
  return { ref, top };
}
