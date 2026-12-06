import { streamText, type PdfTextPage } from '@/engines/pdf-text';
import { characterStats, secondsFor, wordTokens } from '@/engines/text-stats';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type PageCount = {
  number: number;
  words: number;
  characters: number;
  charactersNoSpaces: number;
};

/** Most pages listed one by one; the totals always cover every page. */
export const MAX_TABLE_ROWS = 500;

const hyphenBreak = /(\p{L})-\n(?=\p{Ll})/gu;

/**
 * The text of a page as it would read in a paragraph: words hyphenated across
 * a line end are closed up, and each line break counts as a space.
 */
export function countableText(page: PdfTextPage): string {
  return streamText(page.runs).replace(hyphenBreak, '$1').replace(/\n+/g, ' ');
}

/** Words and characters (as people see them) on one page. */
export function countPage(page: PdfTextPage): PageCount {
  const text = countableText(page);
  const characters = characterStats(text);
  return {
    number: page.number,
    words: wordTokens(text).length,
    characters: characters.characters,
    charactersNoSpaces: characters.withoutWhitespace,
  };
}

function formatTime(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  if (seconds < 60) return s.durationSeconds(totalSeconds > 0 ? Math.max(1, seconds) : 0);
  if (seconds < 3600) return s.durationMinutes(Math.floor(seconds / 60), seconds % 60);
  const minutes = Math.round(seconds / 60);
  return s.durationHours(Math.floor(minutes / 60), minutes % 60);
}

const count = (value: number) => formatNumber(value, 0);

function pace(value: number): number {
  return Number.isFinite(value) ? Math.min(1000, Math.max(50, Math.round(value))) : 230;
}

/** The report: totals, reading time, and a row per page. */
export function wordCountReadout(pages: readonly PageCount[], options: Options): Readout {
  const totals = pages.reduce(
    (sum, page) => ({
      words: sum.words + page.words,
      characters: sum.characters + page.characters,
      charactersNoSpaces: sum.charactersNoSpaces + page.charactersNoSpaces,
    }),
    { words: 0, characters: 0, charactersNoSpaces: 0 },
  );
  const empty = pages.filter((page) => page.charactersNoSpaces === 0).length;
  if (totals.charactersNoSpaces === 0) {
    return {
      summary: { tone: 'warn', text: s.noTextSummary(pages.length) },
      sections: [{ kind: 'note', tone: 'warn', text: s.noTextNote }],
    };
  }
  const wpm = pace(options.readingWpm);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.words, value: count(totals.words) },
        { label: s.characters, value: count(totals.characters) },
        { label: s.charactersNoSpaces, value: count(totals.charactersNoSpaces) },
        { label: s.pages, value: count(pages.length) },
        { label: s.wordsPerPage, value: formatNumber(totals.words / pages.length, 0) },
        {
          label: s.readingTime,
          value: formatTime(secondsFor(totals.words, wpm)),
          hint: s.atPace(wpm),
        },
      ],
    },
  ];
  if (empty > 0) sections.push({ kind: 'note', tone: 'info', text: s.someEmptyNote(empty) });
  const shown = pages.slice(0, MAX_TABLE_ROWS);
  sections.push({
    kind: 'table',
    title: s.perPage,
    columns: [s.page, s.words, s.characters, s.charactersNoSpaces],
    rows: shown.map((page) => [
      String(page.number),
      count(page.words),
      count(page.characters),
      count(page.charactersNoSpaces),
    ]),
    numeric: [0, 1, 2, 3],
  });
  if (pages.length > shown.length) {
    sections.push({ kind: 'note', tone: 'info', text: s.tableCut(shown.length, pages.length) });
  }
  return {
    summary: { tone: 'ok', text: s.summary(totals.words, pages.length) },
    sections,
  };
}
