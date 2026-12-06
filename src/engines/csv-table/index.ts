/**
 * CSV table engine: reads delimited text into rows of cells, keeping the line each row starts on
 * and every quoting fault it had to work around, and writes rows back out with correct quoting.
 *
 * Used by the CSV tools that clean, reformat, validate or re-delimit a table. It is a small
 * RFC 4180 reader of its own rather than a wrapper around a general parser because these tools
 * must report faults by line and column and must treat them the same way every time: a stray
 * quote is kept as a character, and an unclosed quote runs to the end of the text.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type DelimiterName = 'comma' | 'semicolon' | 'tab' | 'pipe';
export type DelimiterChoice = DelimiterName | 'auto';

export const DELIMITER_CHARS: Readonly<Record<DelimiterName, string>> = {
  comma: ',',
  semicolon: ';',
  tab: '\t',
  pipe: '|',
};

const CANDIDATES: readonly DelimiterName[] = ['comma', 'semicolon', 'tab', 'pipe'];

export type TableRow = {
  cells: string[];
  /** The 1-based line the row starts on. */
  line: number;
};

/**
 * `unclosed`: a quoted field never ends, so it holds the rest of the text.
 * `stray`: text follows a closing quote before the delimiter (`"ab"c`); the field is kept
 * exactly as written, quotes included.
 * `bare`: a quote inside a field that does not start with one (`ab"c`); it is kept.
 */
export type QuoteIssue = { kind: 'unclosed' | 'stray' | 'bare'; line: number; column: number };

export type LineEndings = { lf: number; crlf: number; cr: number };

export type ParsedTable = {
  rows: TableRow[];
  delimiter: DelimiterName;
  /** The text started with a byte order mark, which is not part of the first cell. */
  bom: boolean;
  /** Lines with nothing on them at all. They are not rows. */
  blankLines: number[];
  /** Row endings by kind. Line breaks inside quoted fields are not counted. */
  lineEndings: LineEndings;
  issues: QuoteIssue[];
};

const QUOTE = 34;
const SPACE = 32;
const CR = 13;
const LF = 10;

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

export type ParseOptions = {
  /**
   * Accept spaces around a quoted field, as in `a, "b, c" ,d`, instead of treating its quotes
   * as ordinary characters. The spaces are dropped. Spaces around unquoted values are kept.
   */
  looseSpaces?: boolean;
};

/** Reads delimited text. Never throws: faults are reported in `issues`. */
export function parseTable(
  input: string,
  delimiter: DelimiterChoice,
  options: ParseOptions = {},
): ParsedTable {
  const bom = input.charCodeAt(0) === 0xfeff;
  const text = bom ? input.slice(1) : input;
  const name = delimiter === 'auto' ? detectDelimiter(text) : delimiter;
  const looseSpaces = options.looseSpaces ?? false;
  return {
    ...readRows(text, DELIMITER_CHARS[name].charCodeAt(0), Infinity, looseSpaces),
    delimiter: name,
    bom,
  };
}

function readRows(
  text: string,
  delim: number,
  maxRows: number,
  looseSpaces = false,
): Omit<ParsedTable, 'delimiter' | 'bom'> {
  const rows: TableRow[] = [];
  const blankLines: number[] = [];
  const issues: QuoteIssue[] = [];
  const lineEndings: LineEndings = { lf: 0, crlf: 0, cr: 0 };
  const length = text.length;

  let cells: string[] = [];
  let field = '';
  let line = 1;
  let column = 1;
  let rowLine = 1;
  let rowStarted = false;
  // start: at the beginning of a field; plain: inside an unquoted field; after: just past a
  // closing quote.
  let state: 'start' | 'plain' | 'after' = 'start';
  // Where the current quoted field opened, so its quotes can be kept if text follows it.
  let quotedFrom = 0;
  let i = 0;

  const endRow = () => {
    cells.push(field);
    if (rowStarted) rows.push({ cells, line: rowLine });
    else blankLines.push(rowLine);
    cells = [];
    field = '';
    rowStarted = false;
    state = 'start';
  };

  while (i < length && rows.length < maxRows) {
    const code = text.charCodeAt(i);

    if (code === delim) {
      cells.push(field);
      field = '';
      state = 'start';
      rowStarted = true;
      i += 1;
      column += 1;
      continue;
    }

    if (code === LF || code === CR) {
      endRow();
      if (code === CR && text.charCodeAt(i + 1) === LF) {
        lineEndings.crlf += 1;
        i += 2;
      } else {
        if (code === LF) lineEndings.lf += 1;
        else lineEndings.cr += 1;
        i += 1;
      }
      line += 1;
      column = 1;
      rowLine = line;
      continue;
    }

    if (looseSpaces && code === SPACE && state !== 'plain') {
      let next = i;
      while (text.charCodeAt(next) === SPACE) next += 1;
      const after = text.charCodeAt(next);
      const skip =
        state === 'start'
          ? after === QUOTE
          : next >= length || after === delim || after === LF || after === CR;
      if (skip) {
        column += next - i;
        i = next;
        continue;
      }
    }

    if (code === QUOTE && state === 'start') {
      rowStarted = true;
      quotedFrom = i;
      const openLine = line;
      const openColumn = column;
      i += 1;
      column += 1;
      let chunkStart = i;
      let closed = false;
      while (i < length) {
        const inner = text.charCodeAt(i);
        if (inner === QUOTE) {
          field += text.slice(chunkStart, i);
          if (text.charCodeAt(i + 1) === QUOTE) {
            field += '"';
            i += 2;
            column += 2;
            chunkStart = i;
            continue;
          }
          i += 1;
          column += 1;
          closed = true;
          break;
        }
        if (inner === LF || (inner === CR && text.charCodeAt(i + 1) !== LF)) {
          line += 1;
          column = 1;
        } else if (!isLowSurrogate(inner) && inner !== CR) {
          column += 1;
        }
        i += 1;
      }
      if (!closed) {
        field += text.slice(chunkStart, i);
        issues.push({ kind: 'unclosed', line: openLine, column: openColumn });
      }
      state = 'after';
      continue;
    }

    // Any other character, or a quote that does not open a field.
    // `"ab"c` is not a quoted field after all: keep it exactly as written, quotes included.
    if (state === 'after') {
      issues.push({ kind: 'stray', line, column });
      field = text.slice(quotedFrom, i);
    } else if (code === QUOTE) issues.push({ kind: 'bare', line, column });
    state = 'plain';
    rowStarted = true;
    const chunkStart = i;
    while (i < length) {
      const inner = text.charCodeAt(i);
      if (inner === delim || inner === LF || inner === CR) break;
      if (inner === QUOTE && i > chunkStart) issues.push({ kind: 'bare', line, column });
      if (!isLowSurrogate(inner)) column += 1;
      i += 1;
    }
    field += text.slice(chunkStart, i);
  }

  if (rows.length < maxRows && (rowStarted || cells.length > 0 || field !== '')) endRow();
  return { rows, blankLines, lineEndings, issues };
}

const SAMPLE_CHARS = 64 * 1024;
const SAMPLE_ROWS = 50;

/**
 * Picks the delimiter that splits the first rows into the most consistent number of fields,
 * preferring more fields on a tie, then comma, semicolon, tab, pipe. Comma when none splits.
 */
export function detectDelimiter(text: string): DelimiterName {
  const sample = text.slice(0, SAMPLE_CHARS);
  const truncated = text.length > SAMPLE_CHARS;
  let best: DelimiterName = 'comma';
  let bestScore = 0;
  let bestWidth = 0;
  for (const name of CANDIDATES) {
    let { rows } = readRows(sample, DELIMITER_CHARS[name].charCodeAt(0), SAMPLE_ROWS + 1);
    if (truncated || rows.length > SAMPLE_ROWS) rows = rows.slice(0, Math.max(1, rows.length - 1));
    const { value: width, count } = mostCommon(rows.map((row) => row.cells.length));
    if (width < 2) continue;
    const score = count / rows.length;
    if (score > bestScore || (score === bestScore && width > bestWidth)) {
      best = name;
      bestScore = score;
      bestWidth = width;
    }
  }
  return best;
}

/** The most frequent value and how often it occurs; the larger value wins a tie. */
export function mostCommon(values: readonly number[]): { value: number; count: number } {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let value = 0;
  let count = 0;
  for (const [candidate, seen] of counts) {
    if (seen > count || (seen === count && candidate > value)) {
      value = candidate;
      count = seen;
    }
  }
  return { value, count };
}

export type WriteOptions = {
  delimiter: DelimiterName;
  /** Quote every cell, not only those that need it. */
  quoteAll?: boolean;
  newline?: '\n' | '\r\n';
};

/** True when a cell must be quoted to survive being read back. */
export function needsQuotes(cell: string, delimiter: DelimiterName): boolean {
  return (
    cell.includes(DELIMITER_CHARS[delimiter]) ||
    cell.includes('"') ||
    cell.includes('\n') ||
    cell.includes('\r')
  );
}

export function writeTable(rows: readonly (readonly string[])[], options: WriteOptions): string {
  const char = DELIMITER_CHARS[options.delimiter];
  const quote = (cell: string) => `"${cell.replaceAll('"', '""')}"`;
  return rows
    .map((row) => {
      // A row holding one empty cell would read back as a blank line and vanish.
      if (row.length === 1 && row[0] === '') return '""';
      return row
        .map((cell) =>
          options.quoteAll || needsQuotes(cell, options.delimiter) ? quote(cell) : cell,
        )
        .join(char);
    })
    .join(options.newline ?? '\n');
}

/**
 * Turns a comma-separated list of column names or 1-based numbers into 0-based indexes, in the
 * order given and without repeats. A name matches exactly first, then ignoring case.
 */
export function resolveColumns(
  spec: string,
  headers: readonly string[] | null,
  width: number,
): number[] {
  const found: number[] = [];
  for (const raw of spec.split(',')) {
    const token = raw.trim();
    if (!token) continue;
    const index = resolveColumn(token, headers, width);
    if (!found.includes(index)) found.push(index);
  }
  return found;
}

function resolveColumn(token: string, headers: readonly string[] | null, width: number): number {
  if (headers) {
    const exact = headers.findIndex((header) => header.trim() === token);
    if (exact >= 0) return exact;
    const lower = token.toLowerCase();
    const loose = headers.findIndex((header) => header.trim().toLowerCase() === lower);
    if (loose >= 0) return loose;
  }
  if (/^\d+$/.test(token)) {
    const number = Number(token);
    if (number < 1 || number > width) throw new ToolError(s.columnOutOfRange(number, width));
    return number - 1;
  }
  if (!headers) throw new ToolError(s.numbersOnly(token));
  throw new ToolError(s.unknownColumn(token), { detail: s.unknownColumnDetail(width) });
}
