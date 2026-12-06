import { ToolError } from '@/lib/errors';
import { s } from './strings';

/**
 * The code points the fourteen standard PDF fonts can draw: pdf-lib writes them
 * with WinAnsiEncoding (Windows-1252), so this is that character set.
 */
const WIN_ANSI_EXTRA = [
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
  0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a,
  0x0153, 0x017e, 0x0178,
];
const WIN_ANSI = new Set<number>(WIN_ANSI_EXTRA);
for (let code = 0x20; code <= 0x7e; code += 1) WIN_ANSI.add(code);
for (let code = 0xa0; code <= 0xff; code += 1) WIN_ANSI.add(code);

/** True when a standard font can draw every character of `text`. */
export function isStandardText(text: string): boolean {
  for (const char of text) if (!WIN_ANSI.has(char.codePointAt(0) ?? 0)) return false;
  return true;
}

/**
 * Text ready to stamp on one line: Unicode composed (so "é" written as two code
 * points becomes one the standard font has), line breaks, tabs and other
 * control characters turned into spaces, and the ends trimmed.
 */
export function cleanStampText(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .trim();
}

export type TextRun = { text: string; standard: boolean };

function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/**
 * Splits text into runs a standard font can draw and runs it cannot, by whole
 * characters as a reader sees them (a letter with its accents, an emoji with
 * its modifiers). Spaces join the run before them, so "Привет мир" stays one run.
 */
export function splitRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  let pendingSpace = '';
  for (const grapheme of graphemes(text)) {
    if (/^\s+$/u.test(grapheme) && isStandardText(grapheme)) {
      const last = runs[runs.length - 1];
      if (last) last.text += grapheme;
      else pendingSpace += grapheme;
      continue;
    }
    const standard = isStandardText(grapheme);
    const last = runs[runs.length - 1];
    if (last && last.standard === standard) last.text += grapheme;
    else runs.push({ text: pendingSpace + grapheme, standard });
    pendingSpace = '';
  }
  if (pendingSpace) runs.push({ text: pendingSpace, standard: true });
  return runs;
}

/** The distinct characters of `text` a standard font cannot draw, in order of appearance. */
export function nonStandardCharacters(text: string): string[] {
  const seen = new Set<string>();
  for (const grapheme of graphemes(text)) if (!isStandardText(grapheme)) seen.add(grapheme);
  return [...seen];
}

/**
 * Fills `{name}` placeholders from `values` (names are matched without regard
 * to case). `{{` and `}}` write a literal brace. A placeholder that is not in
 * `values` is an error that lists the ones that are, so a typo never ends up
 * printed on every page.
 */
export function expandTokens(template: string, values: Record<string, string>): string {
  const lookup = new Map(Object.entries(values).map(([key, value]) => [key.toLowerCase(), value]));
  return template.replace(/\{\{|\}\}|\{([^{}]*)\}/g, (match, name: string | undefined) => {
    if (match === '{{') return '{';
    if (match === '}}') return '}';
    const value = lookup.get((name ?? '').trim().toLowerCase());
    if (value === undefined) {
      const known = Object.keys(values)
        .map((key) => `{${key}}`)
        .join(', ');
      throw new ToolError(s.unknownToken(name ?? ''), { detail: s.knownTokens(known) });
    }
    return value;
  });
}

export type CalendarDate = { year: number; month: number; day: number };

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Reads a date typed as year-month-day (dashes, slashes or dots; full-width
 * digits allowed). Never handed to `Date` as a string, which browsers read
 * differently. Impossible days such as 2026-02-30 are refused.
 */
export function parseCalendarDate(text: string): CalendarDate {
  const trimmed = text
    .normalize('NFKC')
    .trim()
    .replace(/[‐-―−]/g, '-');
  if (!trimmed) throw new ToolError(s.enterDate, { detail: s.dateHelp });
  const match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(trimmed);
  if (!match) throw new ToolError(s.notADate(trimmed), { detail: s.dateHelp });
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new ToolError(s.noSuchDay(trimmed), { detail: s.dateHelp });
  }
  return { year, month, day };
}

/** The calendar date of `now` in the device's own time zone. */
export function localCalendarDate(now: Date): CalendarDate {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

export const DATE_FORMATS = [
  'iso',
  'dmy-slash',
  'mdy-slash',
  'dmy-dot',
  'long',
  'long-us',
  'short',
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

/** Writes a date in one of the `DATE_FORMATS`. Digits are always ASCII. */
export function formatCalendarDate(date: CalendarDate, format: DateFormat): string {
  const { year, month, day } = date;
  const y = pad(year, 4);
  switch (format) {
    case 'iso':
      return `${y}-${pad(month)}-${pad(day)}`;
    case 'dmy-slash':
      return `${pad(day)}/${pad(month)}/${y}`;
    case 'mdy-slash':
      return `${pad(month)}/${pad(day)}/${y}`;
    case 'dmy-dot':
      return `${pad(day)}.${pad(month)}.${y}`;
    case 'long':
      return s.longDate(day, s.month(month - 1), year);
    case 'long-us':
      return s.longDateUs(day, s.month(month - 1), year);
    case 'short':
      return s.longDate(day, s.monthShort(month - 1), year);
  }
}
