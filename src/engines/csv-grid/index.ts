/**
 * CSV grid engine: delimited text to a table of strings and back, plus column lookup by name.
 *
 * For tools that change a table and write CSV again (sort, filter, merge or split columns, find
 * empty cells, convert to SQL). Every cell stays the text that was written. Papa Parse is loaded
 * the first time a function runs, so importing this module costs a page nothing.
 */
import { uniqueHeaders, type Delimiter, type DelimiterName } from '@/engines/csv';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type { Delimiter, DelimiterName };

const DELIMITERS: Record<DelimiterName, string> = {
  comma: ',',
  semicolon: ';',
  tab: '\t',
  pipe: '|',
};

export type GridReadOptions = {
  /** `auto` picks whichever of comma, semicolon, tab and pipe splits the rows most consistently. */
  delimiter: Delimiter;
  /** Treat the first row as column names. Without one, columns are named column_1, column_2… */
  header: boolean;
};

export type Grid = {
  /** Unique, non-blank column names (blank and repeated names are numbered). */
  headers: string[];
  /** The names exactly as the file wrote them, or null when there was no header row. */
  original: string[] | null;
  /** Every row has exactly `headers.length` cells; short rows are padded with "". */
  rows: string[][];
  /** The delimiter character that was used, so the table can be written back the same way. */
  delimiter: string;
  /** Rows whose field count differed from the header's. */
  ragged: number;
};

export async function readGrid(text: string, options: GridReadOptions): Promise<Grid> {
  const { default: Papa } = await import('papaparse');
  const csv = text.replace(/^﻿/, '');
  if (!csv.trim()) throw new ToolError(s.noCsv);

  const parsed = Papa.parse<string[]>(csv, {
    delimiter: options.delimiter === 'auto' ? '' : DELIMITERS[options.delimiter],
    delimitersToGuess: [',', ';', '\t', '|'],
    skipEmptyLines: true,
    header: false,
  });
  const fatal = parsed.errors.find((error) => error.type === 'Quotes');
  if (fatal) {
    throw new ToolError(s.quotingProblem, {
      detail: s.quotingDetail(fatal.message, typeof fatal.row === 'number' ? fatal.row + 1 : null),
    });
  }
  const all = parsed.data;
  if (all.length === 0) throw new ToolError(s.noCsv);

  const first = all[0] ?? [];
  const body = options.header ? all.slice(1) : all;
  // Without a header the widest row decides; with one, extra fields get columns of their own
  // rather than disappearing.
  let width = options.header ? first.length : 0;
  let ragged = 0;
  for (const row of body) {
    if (options.header && row.length !== first.length) ragged += 1;
    if (row.length > width) width = row.length;
  }
  const names = options.header
    ? [...first, ...Array.from({ length: width - first.length }, () => '')]
    : Array.from({ length: width }, () => '');
  const rows = body.map((row) =>
    row.length === width ? row : [...row, ...Array.from({ length: width - row.length }, () => '')],
  );
  return {
    headers: uniqueHeaders(names),
    original: options.header ? names : null,
    rows,
    delimiter: parsed.meta.delimiter || ',',
    ragged,
  };
}

/** Writes a table back as CSV with `\n` line ends, quoting only the fields that need it. */
export async function writeGrid(
  headers: readonly string[] | null,
  rows: readonly (readonly string[])[],
  delimiter: string,
): Promise<string> {
  const { default: Papa } = await import('papaparse');
  const data = headers ? [headers as string[], ...(rows as string[][])] : (rows as string[][]);
  if (data.length === 0) return '';
  return Papa.unparse(data, { delimiter, newline: '\n', header: false });
}

/**
 * Finds a column by name (exact first, then ignoring case and surrounding spaces) or by its
 * 1-based position written as `#3`.
 */
export function findColumn(ref: string, headers: readonly string[]): number {
  const wanted = ref.trim();
  if (!wanted) throw new ToolError(s.noColumnGiven);
  const exact = headers.indexOf(wanted);
  if (exact >= 0) return exact;
  const folded = wanted.toLowerCase();
  const loose = headers.findIndex((name) => name.trim().toLowerCase() === folded);
  if (loose >= 0) return loose;
  const position = /^#(\d+)$/.exec(wanted);
  if (position) {
    const index = Number(position[1]);
    if (index >= 1 && index <= headers.length) return index - 1;
    throw new ToolError(s.columnOutOfRange(index, headers.length));
  }
  throw new ToolError(s.unknownColumn(wanted), { detail: s.columnsAre(listColumns(headers)) });
}

/** Column names for a message, cut short after twenty. */
export function listColumns(headers: readonly string[]): string {
  const shown = headers.slice(0, 20).join(', ');
  return headers.length > 20 ? `${shown}, …` : shown;
}

/**
 * Splits a list of column references on commas. A name that itself holds a comma can be wrapped
 * in double quotes: `"City, state", zip`.
 */
export function splitColumnList(text: string): string[] {
  const refs: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        current += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      refs.push(current.trim());
      current = '';
    } else current += char;
  }
  refs.push(current.trim());
  return refs.filter((ref) => ref !== '');
}

/**
 * Reads the escapes people type in a one-line separator field: `\t` is a tab, `\n` a line break
 * and `\\` a backslash. Anything else is kept exactly as typed, spaces included.
 */
export function readEscapes(text: string): string {
  return text.replace(/\\([tn\\])/g, (_, char: string) =>
    char === 't' ? '\t' : char === 'n' ? '\n' : '\\',
  );
}
