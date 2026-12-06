import { looksLikeFormula } from '@/engines/csv';
import { streamText, type TextRun } from '@/engines/pdf-text';
import { compilePattern } from '@/engines/regex-run';
import type { Readout, ReadoutSection, ReadoutSegment } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** The searchable text of one PDF: one string per page. */
export type IndexedPdf = { name: string; pages: string[] };

export type Hit = {
  /** Index into the list of PDFs searched. */
  file: number;
  /** One-based. */
  page: number;
  before: string;
  match: string;
  after: string;
};

export type SearchResult = {
  /** The first MAX_HITS matches, in file and page order. */
  hits: Hit[];
  /** Matches counted, up to MAX_COUNT. */
  total: number;
  /** Matches per PDF, in the same order as the PDFs. */
  perFile: number[];
  /** True when counting stopped at MAX_COUNT. */
  capped: boolean;
};

/** Matches kept with their context (and written to the CSV). */
export const MAX_HITS = 5000;
/** Matches counted before the search gives up counting. */
export const MAX_COUNT = 100_000;
/** Matches drawn in the results pane; the rest are in the CSV. */
export const MAX_SHOWN = 500;
/** Characters of context on each side of a match. */
export const CONTEXT = 60;
/** All the PDFs' text together, in UTF-16 code units: about 128 MB of memory. */
export const MAX_INDEX_CHARS = 64 * 1024 * 1024;

const hyphenBreak = /(\p{L})-\n(?=\p{Ll})/gu;

/**
 * A page's text as one searchable line: words hyphenated across a line end are
 * closed up and all white space becomes single spaces, so a phrase that wraps
 * onto the next line is still found.
 */
export function pageText(runs: readonly TextRun[]): string {
  return streamText(runs).replace(hyphenBreak, '$1').replace(/\s+/g, ' ').trim();
}

/** Characters that have a meaning in a pattern, escaped so they match themselves. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

/**
 * The pattern for a search, or null when there is nothing to search for.
 * Throws a ToolError, with the browser's reason, for a malformed pattern.
 */
export function buildMatcher(options: Options): RegExp | null {
  const flags = options.matchCase ? 'g' : 'gi';
  if (options.mode === 'regex') {
    if (options.query === '') return null;
    // Without the u flag, so patterns behave as in most editors and \- stays legal.
    return compilePattern(options.query, flags);
  }
  const words = options.query.trim().replace(/\s+/g, ' ');
  if (words === '') return null;
  // A space in the query matches any run of white space in the text.
  return compilePattern(words.split(' ').map(escapeRegExp).join('\\s+'), `${flags}u`);
}

const WORD = /[\p{L}\p{N}\p{M}_]/u;

function codePointBefore(text: string, index: number): string {
  if (index <= 0) return '';
  const low = text.charCodeAt(index - 1);
  const start = low >= 0xdc00 && low <= 0xdfff && index >= 2 ? index - 2 : index - 1;
  return String.fromCodePoint(text.codePointAt(start) ?? 0);
}

function codePointAt(text: string, index: number): string {
  if (index >= text.length) return '';
  return String.fromCodePoint(text.codePointAt(index) ?? 0);
}

/**
 * True when a match does not continue a word on either side. Only edges that
 * are themselves word characters are checked, so "C++" is a whole word in
 * "C++ code". Written without lookbehind, which older Safari lacks.
 */
export function isWholeWord(text: string, start: number, end: number): boolean {
  const first = codePointAt(text, start);
  const last = codePointBefore(text, end);
  if (WORD.test(first) && WORD.test(codePointBefore(text, start))) return false;
  if (WORD.test(last) && WORD.test(codePointAt(text, end))) return false;
  return true;
}

/** Moves an index off the second half of a surrogate pair, so context never splits an emoji. */
function safeIndex(text: string, index: number, direction: -1 | 1): number {
  const code = text.charCodeAt(index);
  if (index > 0 && index < text.length && code >= 0xdc00 && code <= 0xdfff) {
    return index + (direction === -1 ? -1 : 1);
  }
  return index;
}

/** Up to CONTEXT characters each side of a match, cut at a space where one is near, with ellipses. */
export function contextAround(
  text: string,
  start: number,
  end: number,
): { before: string; after: string } {
  let from = safeIndex(text, Math.max(0, start - CONTEXT), 1);
  if (from > 0) {
    const space = text.indexOf(' ', from);
    if (space !== -1 && space < start && space - from < 20) from = space + 1;
  }
  let to = safeIndex(text, Math.min(text.length, end + CONTEXT), -1);
  if (to < text.length) {
    const space = text.lastIndexOf(' ', to);
    if (space > end && to - space < 20) to = space;
  }
  return {
    before: `${from > 0 ? '…' : ''}${text.slice(from, start)}`,
    after: `${text.slice(end, to)}${to < text.length ? '…' : ''}`,
  };
}

/**
 * Every match of the search in every page of every PDF. Empty matches are
 * skipped: they mark a position, not text anyone is looking for. Runs in a
 * worker, because a pattern someone typed can take a very long time.
 */
export function searchPdfs(docs: readonly IndexedPdf[], options: Options): SearchResult {
  const result: SearchResult = { hits: [], total: 0, perFile: docs.map(() => 0), capped: false };
  const matcher = buildMatcher(options);
  if (!matcher) return result;
  const whole = options.mode === 'text' && options.wholeWord;
  docs.forEach((doc, file) => {
    doc.pages.forEach((text, pageIndex) => {
      if (result.capped) return;
      matcher.lastIndex = 0;
      for (;;) {
        const found = matcher.exec(text);
        if (!found) break;
        const start = found.index;
        const end = start + found[0].length;
        if (found[0] === '') {
          matcher.lastIndex = safeIndex(text, start + 1, 1);
          if (matcher.lastIndex > text.length) break;
          continue;
        }
        if (whole && !isWholeWord(text, start, end)) {
          // Try again from the next character, so "art" can still match after "cart art".
          matcher.lastIndex = safeIndex(text, start + 1, 1);
          continue;
        }
        if (result.total >= MAX_COUNT) {
          result.capped = true;
          return;
        }
        result.total += 1;
        result.perFile[file] = (result.perFile[file] ?? 0) + 1;
        if (result.hits.length < MAX_HITS) {
          result.hits.push({
            file,
            page: pageIndex + 1,
            match: found[0],
            ...contextAround(text, start, end),
          });
        }
      }
    });
  });
  return result;
}

/** Files whose every page came back without text: scanned, or drawn as outlines. */
export function hasNoText(doc: IndexedPdf): boolean {
  return doc.pages.every((page) => page === '');
}

export function searchReadout(docs: readonly IndexedPdf[], result: SearchResult): Readout {
  const searched = docs.length;
  const filesWithHits = result.perFile.filter((count) => count > 0).length;
  const sections: ReadoutSection[] = [];
  let shown = 0;
  docs.forEach((doc, file) => {
    const count = result.perFile[file] ?? 0;
    if (count === 0 || shown >= MAX_SHOWN) return;
    const segments: ReadoutSegment[] = [];
    for (const hit of result.hits) {
      if (hit.file !== file || shown >= MAX_SHOWN) continue;
      shown += 1;
      segments.push(
        { text: `${s.pageLine(hit.page)}${hit.before}` },
        { text: hit.match, tone: 'hit' },
        { text: `${hit.after}\n` },
      );
    }
    sections.push({ kind: 'segments', title: s.fileTitle(doc.name, count), segments, mono: false });
  });
  if (result.capped) sections.push({ kind: 'note', tone: 'warn', text: s.countCapped(MAX_COUNT) });
  else if (shown < result.total) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.shownOnly(shown, result.total, result.hits.length),
    });
  }
  const unsearchable = docs.filter(hasNoText).length;
  if (unsearchable > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.noTextNote(unsearchable) });
  }
  const missing = docs.filter((doc, file) => (result.perFile[file] ?? 0) === 0 && !hasNoText(doc));
  if (missing.length > 0 && result.total > 0) {
    sections.push({
      kind: 'rows',
      title: s.noMatchFiles,
      rows: missing.map((doc) => ({ label: s.file, value: doc.name })),
    });
  }
  return {
    summary:
      result.total === 0
        ? { tone: 'neutral', text: s.summaryNone(searched) }
        : { tone: 'ok', text: s.summary(result.total, filesWithHits, searched) },
    sections,
  };
}

function csvCell(value: string): string {
  // A leading quote stops a spreadsheet from running a match as a formula.
  const safe = looksLikeFormula(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Every kept match as CSV: file, page, before, match, after. UTF-8 with a byte order mark. */
export function hitsCsv(docs: readonly IndexedPdf[], result: SearchResult): string {
  const rows = [[s.file, s.page, s.before, s.match, s.after]];
  for (const hit of result.hits) {
    rows.push([docs[hit.file]?.name ?? '', String(hit.page), hit.before, hit.match, hit.after]);
  }
  return `﻿${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** The code units of text a set of PDFs holds, to keep the index within MAX_INDEX_CHARS. */
export function indexSize(docs: readonly IndexedPdf[]): number {
  return docs.reduce(
    (sum, doc) => sum + doc.pages.reduce((pages, page) => pages + page.length, 0),
    0,
  );
}
