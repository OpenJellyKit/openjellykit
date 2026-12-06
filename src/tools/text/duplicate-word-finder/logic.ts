import { doubledWords, rankWords, wordTokens, type DoubledWord } from '@/engines/text-stats';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection, ReadoutSegment } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Rows in the table of doubled words. */
export const TABLE_ROWS = 500;
/** Texts longer than this are not repeated back with marks: the table is enough. */
export const MARK_LIMIT = 50_000;
/** Characters of context on each side of a doubled word. */
const CONTEXT = 30;

function isLowSurrogate(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  return code >= 0xdc00 && code <= 0xdfff;
}

/** Never cut an emoji or other astral character in half. */
function safeStart(text: string, index: number): number {
  return index > 0 && isLowSurrogate(text, index) ? index - 1 : Math.max(0, index);
}

function safeEnd(text: string, index: number): number {
  return index < text.length && isLowSurrogate(text, index)
    ? index + 1
    : Math.min(text.length, index);
}

function context(text: string, found: DoubledWord): string {
  const from = safeStart(text, found.start - CONTEXT);
  const to = safeEnd(text, found.end + CONTEXT);
  const squash = (piece: string) => piece.replace(/\s+/gu, ' ');
  let before = squash(text.slice(from, found.start));
  let after = squash(text.slice(found.end, to));
  // Drop a word cut in half at either edge.
  if (from > 0 && /\S/u.test(text.charAt(from - 1))) before = before.replace(/^\S+/u, '');
  if (to < text.length && /\S/u.test(text.charAt(to))) after = after.replace(/\S+$/u, '');
  before = before.trimStart();
  after = after.trimEnd();
  return (
    (from > 0 ? s.ellipsis : '') +
    before +
    squash(text.slice(found.start, found.end)) +
    after +
    (to < text.length ? s.ellipsis : '')
  );
}

/** 1-based line numbers for positions given in ascending order, in one pass. */
function lineNumbers(text: string, positions: readonly number[]): number[] {
  const numbers: number[] = [];
  let line = 1;
  let scanned = 0;
  for (const position of positions) {
    for (; scanned < position; scanned += 1) {
      const code = text.charCodeAt(scanned);
      if (code === 10 || (code === 13 && text.charCodeAt(scanned + 1) !== 10)) line += 1;
    }
    numbers.push(line);
  }
  return numbers;
}

function marked(text: string, found: readonly DoubledWord[]): ReadoutSegment[] {
  const segments: ReadoutSegment[] = [];
  let at = 0;
  for (const entry of found) {
    if (entry.start > at) segments.push({ text: text.slice(at, entry.start) });
    segments.push({ text: text.slice(entry.start, entry.end), tone: 'hit' });
    at = entry.end;
  }
  if (at < text.length) segments.push({ text: text.slice(at) });
  return segments;
}

export function findDuplicates(text: string, options: Options): Readout {
  const tokens = wordTokens(text);
  if (tokens.length === 0) {
    return { summary: { tone: 'neutral', text: s.noWords }, sections: [] };
  }
  const found = doubledWords(text, tokens);
  const sections: ReadoutSection[] = [];

  if (found.length > 0) {
    const shown = found.slice(0, TABLE_ROWS);
    const lines = lineNumbers(
      text,
      shown.map((entry) => entry.start),
    );
    sections.push({
      kind: 'table',
      title: s.doubledTitle,
      columns: [s.line, s.doubled, s.context],
      rows: shown.map((entry, index) => [
        formatNumber(lines[index] ?? 1, 0),
        s.repeatedTimes(entry.word, entry.times),
        context(text, entry),
      ]),
      numeric: [0],
    });
    if (found.length > TABLE_ROWS) {
      sections.push({ kind: 'note', tone: 'info', text: s.shownFirst(TABLE_ROWS, found.length) });
    }
    sections.push(
      text.length <= MARK_LIMIT
        ? { kind: 'segments', title: s.highlightTitle, segments: marked(text, found) }
        : { kind: 'note', tone: 'info', text: s.tooLongToMark(MARK_LIMIT) },
    );
    sections.push({ kind: 'note', tone: 'info', text: s.legitimateNote });
  }

  const frequent = rankWords(tokens, {
    limit: 15,
    includeCommon: options.includeCommon,
    minCount: 2,
  });
  sections.push(
    frequent.length > 0
      ? {
          kind: 'table',
          title: options.includeCommon ? s.overusedTitle : s.overusedTitleExcluding,
          columns: [s.word, s.count, s.share],
          rows: frequent.map((entry) => [
            entry.word,
            formatNumber(entry.count, 0),
            s.percent(formatNumber(entry.share * 100, 1)),
          ]),
          numeric: [1, 2],
        }
      : { kind: 'note', tone: 'neutral', text: s.noOverused },
  );

  return {
    summary: found.length
      ? { tone: 'warn', text: s.foundDoubled(found.length) }
      : { tone: 'ok', text: s.noneDoubled },
    sections,
  };
}
