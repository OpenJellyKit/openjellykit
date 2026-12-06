import { looksLikeFormula } from '@/engines/csv';
import { writeTable } from '@/engines/csv-table';
import { parsePageRanges } from '@/engines/pdf-pages';
import type { PageLayout } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  detectTables,
  lineMiddle,
  MAX_COLUMNS,
  slot,
  whitespaceColumns,
  type Fragment,
  type Grid,
  type Line,
  type Table,
} from './detect';
import type { Options } from './options';
import { s } from './strings';

export {
  detectTables,
  groupRows,
  isNumeric,
  lineMiddle,
  MAX_COLUMNS,
  MAX_RUNS,
  readText,
  whitespaceColumns,
} from './detect';
export type { Grid, Line, Table } from './detect';

/** The most pages read in one go: each page's text is kept while the tables are reviewed. */
export const MAX_PAGES = 300;
/** Rows shown in a table's preview; the export always has every row. */
export const PREVIEW_ROWS = 200;

export type PageStatus = 'tables' | 'none' | 'scanned' | 'blank';

export type PageResult = {
  number: number;
  width: number;
  height: number;
  /** The page's upright text, top to bottom. */
  lines: Line[];
  /** The tables as found, before any correction. */
  detected: Table[];
  status: PageStatus;
  /** Strings a reader sees turned, which are not read into tables. */
  turned: number;
  /** Strings left out for unusable positions, or past the per-page limit. */
  dropped: number;
  /** The page drew more lines than were examined. */
  truncated: boolean;
};

/** Reads one page's tables. A page with no text but images on it is reported as a probable scan. */
export function analysePage(layout: PageLayout): PageResult {
  const { tables, text } = detectTables(layout);
  let status: PageStatus = 'tables';
  if (tables.length === 0) {
    if (text.lines.length > 0) status = 'none';
    else status = layout.images > 0 ? 'scanned' : 'blank';
  }
  return {
    number: layout.number,
    width: layout.width,
    height: layout.height,
    lines: text.lines,
    detected: tables,
    status,
    turned: text.turned,
    dropped: text.dropped + text.skipped,
    truncated: layout.truncated,
  };
}

/**
 * The one-based page numbers a selection names, in page order. Empty means
 * every page. More than MAX_PAGES is refused with a way forward.
 */
export function choosePages(spec: string, pageCount: number): number[] {
  const indices =
    spec.trim() === ''
      ? Array.from({ length: pageCount }, (_, i) => i)
      : parsePageRanges(spec, pageCount);
  const numbers = [...new Set(indices)].sort((p, q) => p - q).map((index) => index + 1);
  if (numbers.length > MAX_PAGES) {
    throw new ToolError(s.tooManyPages(numbers.length, MAX_PAGES), {
      detail: s.tooManyPagesHelp,
    });
  }
  return numbers;
}

/** Refuses a document none of whose chosen pages has text, saying why if it can. */
export function checkHasText(pages: readonly PageResult[]): void {
  if (pages.some((page) => page.lines.length > 0)) return;
  if (pages.some((page) => page.status === 'scanned')) {
    throw new ToolError(s.scanned, { detail: s.scannedHelp });
  }
  throw new ToolError(s.noText, { detail: s.noTextHelp });
}

type Item = { line: number; x: number; text: string };
type Word = { text: string; x0: number; x1: number };

/** The words of a fragment, each placed in proportion to where it falls in its string. */
function wordsOf(fragment: Fragment): Word[] {
  const result: Word[] = [];
  for (const part of fragment.parts) {
    const width = part.x1 - part.x0;
    const length = part.text.length || 1;
    for (const match of part.text.matchAll(/\S+/gu)) {
      result.push({
        text: match[0],
        x0: part.x0 + (width * match.index) / length,
        x1: part.x0 + (width * (match.index + match[0].length)) / length,
      });
    }
  }
  return result;
}

export type Cells = {
  /** Rows of cells; the lines of a wrapped cell are separated by "\n". */
  cells: string[][];
  /** For each row, the middle of each text line in it, top first. */
  rowLines: number[][];
};

/**
 * The text of each cell of a grid. A line belongs to the row its middle is
 * in, a fragment to the column it starts in. A fragment that runs across a
 * column boundary is split into words, each going where its middle is, so a
 * boundary placed by hand between two words separates them.
 */
export function cellsOf(lines: readonly Line[], grid: Grid): Cells {
  const rowCount = grid.rows.length + 1;
  const columnCount = grid.columns.length + 1;
  const items: Item[][][] = Array.from({ length: rowCount }, () =>
    Array.from({ length: columnCount }, () => []),
  );
  const rowLines: number[][] = Array.from({ length: rowCount }, () => []);
  for (const line of lines) {
    const middle = lineMiddle(line);
    if (middle < grid.top || middle > grid.bottom) continue;
    const row = slot(grid.rows, middle);
    const cellsOfRow = items[row]!;
    let used = false;
    for (const fragment of line.fragments) {
      const centre = (fragment.x0 + fragment.x1) / 2;
      if (centre < grid.left || centre > grid.right) continue;
      used = true;
      const first = slot(grid.columns, fragment.x0);
      const last = slot(grid.columns, fragment.x1);
      if (first === last) {
        cellsOfRow[first]!.push({ line: middle, x: fragment.x0, text: fragment.text });
        continue;
      }
      for (const word of wordsOf(fragment)) {
        const column = Math.min(columnCount - 1, slot(grid.columns, (word.x0 + word.x1) / 2));
        cellsOfRow[column]!.push({ line: middle, x: word.x0, text: word.text });
      }
    }
    if (used) rowLines[row]!.push(middle);
  }
  const cells = items.map((row) =>
    row.map((list) => {
      list.sort((p, q) => p.line - q.line || p.x - q.x);
      let text = '';
      let previous: number | null = null;
      for (const item of list) {
        if (previous === null) text = item.text;
        else text += (item.line === previous ? ' ' : '\n') + item.text;
        previous = item.line;
      }
      return text;
    }),
  );
  return { cells, rowLines };
}

const HYPHEN_AT_END = /\p{L}-$/u;

/**
 * A cell's text as exported. With `space`, wrapped lines are joined with a
 * space, or with nothing after a hyphen that ends a line ("cross-" and
 * "border" give "cross-border"). With `newline` they keep their line breaks.
 */
export function cellText(text: string, wrap: Options['wrap']): string {
  if (wrap === 'newline') return text;
  let joined = '';
  for (const line of text.split('\n')) {
    if (joined === '') joined = line;
    else joined += HYPHEN_AT_END.test(joined) ? line : ` ${line}`;
  }
  return joined;
}

/**
 * Text a spreadsheet would run as a formula (starting with =, +, -, @, a tab
 * or a carriage return, and not a plain signed number) gets a leading
 * apostrophe, which spreadsheets read as "show this as text".
 */
export function protectFormula(text: string): string {
  return looksLikeFormula(text) ? `'${text}` : text;
}

/** The rows of a table as they will be written. */
export function tableRows(
  cells: readonly (readonly string[])[],
  options: Pick<Options, 'wrap' | 'formulas'>,
): string[][] {
  return cells.map((row) =>
    row.map((cell) => {
      const text = cellText(cell, options.wrap);
      return options.formulas === 'protect' ? protectFormula(text) : text;
    }),
  );
}

/** RFC 4180 CSV: commas, CRLF line ends, quotes only where a cell needs them. No byte-order mark. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) return '';
  return `${writeTable(rows, { delimiter: 'comma', newline: '\r\n' })}\r\n`;
}

const PLAIN_NUMBER = /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/u;
const LEADING_ZERO = /^-?0\d/u;

/**
 * The number a cell holds when that is unambiguous (`1234`, `-5.5`,
 * `1,234.50`), for a spreadsheet cell. Leading zeros, other separators,
 * currency signs and percentages stay text, exactly as printed.
 */
export function numberValue(text: string): number | null {
  if (!PLAIN_NUMBER.test(text) || LEADING_ZERO.test(text)) return null;
  const value = Number(text.replaceAll(',', ''));
  return Number.isFinite(value) && Math.abs(value) < 1e15 ? value : null;
}

const SHEET_FORBIDDEN = /[[\]:*?/\\]/gu;

/** Sheet names: at most 31 characters, none of []:*?/\, unique ignoring case. */
export function sheetNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  return names.map((name) => {
    const clean = name.replace(SHEET_FORBIDDEN, ' ').trim().slice(0, 31) || code`Sheet`;
    let candidate = clean;
    for (let n = 2; seen.has(candidate.toLowerCase()); n += 1) {
      const suffix = code` (${n})`;
      candidate = clean.slice(0, 31 - suffix.length) + suffix;
    }
    seen.add(candidate.toLowerCase());
    return candidate;
  });
}

export type Sheet = { name: string; rows: string[][] };

/**
 * An .xlsx workbook with one sheet per table. Every cell is written as text,
 * so nothing in it can run as a formula, except unambiguous numbers, which
 * are written as numbers.
 */
export async function toXlsx(sheets: readonly Sheet[]): Promise<Uint8Array> {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  const names = sheetNames(sheets.map((sheet) => sheet.name));
  sheets.forEach((sheet, index) => {
    const data = sheet.rows.map((row) =>
      row.map((cell) => {
        const value = numberValue(cell);
        return value === null ? { t: 's', v: cell } : { t: 'n', v: value };
      }),
    );
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(data), names[index]);
  });
  const written: unknown = XLSX.write(book, { type: 'array', bookType: 'xlsx', compression: true });
  return new Uint8Array(written as ArrayBuffer);
}

/** "Report.pdf" to "Report". */
export function baseNameOf(pdfName: string): string {
  return pdfName.replace(/\.pdf$/iu, '').trim() || code`tables`;
}

/** The file of one table: "Report-page-2-table-1.csv". */
export function tableFileName(
  base: string,
  page: number,
  index: number,
  extension: string,
): string {
  return code`${base}-page-${page}-table-${index}.${extension}`;
}

// Correcting a grid. Every function returns a new grid and keeps it valid:
// boundaries ascending, strictly inside the edges and at least MIN_CELL / 2 apart.

/** Narrowest a column or row may be made, in points. */
export const MIN_CELL = 2;

function tidy(values: readonly number[], low: number, high: number): number[] {
  const sorted = values
    .filter((v) => Number.isFinite(v) && v > low + MIN_CELL / 2 && v < high - MIN_CELL / 2)
    .sort((p, q) => p - q);
  const result: number[] = [];
  for (const value of sorted) {
    if (result.length === 0 || value - result[result.length - 1]! >= MIN_CELL / 2) {
      result.push(value);
    }
  }
  return result;
}

/** Moves a column boundary, kept between the table's edges; boundaries are re-sorted. */
export function moveColumn(grid: Grid, index: number, x: number): Grid {
  if (index < 0 || index >= grid.columns.length || !Number.isFinite(x)) return grid;
  const clamped = Math.min(grid.right - MIN_CELL, Math.max(grid.left + MIN_CELL, x));
  const columns = grid.columns.map((value, i) => (i === index ? clamped : value));
  return { ...grid, columns: tidy(columns, grid.left, grid.right) };
}

/** Adds a column boundary in the middle of the widest column. */
export function addColumn(grid: Grid): Grid {
  if (grid.columns.length >= MAX_COLUMNS) return grid;
  const edges = [grid.left, ...grid.columns, grid.right];
  let widest = 0;
  for (let i = 1; i < edges.length - 1; i += 1) {
    if (edges[i + 1]! - edges[i]! > edges[widest + 1]! - edges[widest]!) widest = i;
  }
  const from = edges[widest]!;
  const to = edges[widest + 1]!;
  if (to - from < MIN_CELL * 2) return grid;
  return { ...grid, columns: tidy([...grid.columns, (from + to) / 2], grid.left, grid.right) };
}

export function removeColumn(grid: Grid, index: number): Grid {
  return { ...grid, columns: grid.columns.filter((_, i) => i !== index) };
}

export type Edge = 'left' | 'right' | 'top' | 'bottom';

/** Moves one edge of the table, within the page; boundaries left outside are dropped. */
export function setEdge(
  grid: Grid,
  edge: Edge,
  value: number,
  page: { width: number; height: number },
): Grid {
  if (!Number.isFinite(value)) return grid;
  const next = { ...grid };
  if (edge === 'left') next.left = Math.min(grid.right - MIN_CELL, Math.max(0, value));
  if (edge === 'right') next.right = Math.max(grid.left + MIN_CELL, Math.min(page.width, value));
  if (edge === 'top') next.top = Math.min(grid.bottom - MIN_CELL, Math.max(0, value));
  if (edge === 'bottom') next.bottom = Math.max(grid.top + MIN_CELL, Math.min(page.height, value));
  return {
    ...next,
    columns: tidy(next.columns, next.left, next.right),
    rows: tidy(next.rows, next.top, next.bottom),
  };
}

/** Joins row `index` with the row below it. */
export function joinRows(grid: Grid, index: number): Grid {
  if (index < 0 || index >= grid.rows.length) return grid;
  return { ...grid, rows: grid.rows.filter((_, i) => i !== index) };
}

/** Splits a row so that each text line in it (given by its middle) becomes a row of its own. */
export function splitRow(grid: Grid, lineMiddles: readonly number[]): Grid {
  const sorted = [...lineMiddles].sort((p, q) => p - q);
  const added: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) added.push((sorted[i - 1]! + sorted[i]!) / 2);
  if (added.length === 0) return grid;
  return { ...grid, rows: tidy([...grid.rows, ...added], grid.top, grid.bottom) };
}

/**
 * A grid set up by hand for text the detection did not take as a table:
 * around every line not already in a table (or every line, if all are), with
 * column boundaries where whitespace suggests them (perhaps none) and one row
 * per line of text. Null for a page with no text.
 */
export function manualTable(
  page: Pick<PageResult, 'lines' | 'width' | 'height'>,
  existing: readonly Table[],
): Table | null {
  const inTable = (line: Line) => {
    const middle = lineMiddle(line);
    return existing.some((table) => middle >= table.grid.top && middle <= table.grid.bottom);
  };
  const free = page.lines.filter((line) => !inTable(line));
  const lines = free.length > 0 ? free : page.lines;
  if (lines.length === 0) return null;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const line of lines) {
    top = Math.min(top, line.top);
    bottom = Math.max(bottom, line.bottom);
    for (const fragment of line.fragments) {
      left = Math.min(left, fragment.x0);
      right = Math.max(right, fragment.x1);
    }
  }
  const box = {
    left: Math.max(0, left - 1),
    right: Math.min(page.width, right + 1),
    top: Math.max(0, top - 1),
    bottom: Math.min(page.height, bottom + 1),
  };
  const multi = lines.filter((line) => line.fragments.length >= 2);
  const size = lines[0]?.size ?? 10;
  const found = whitespaceColumns(
    multi.flatMap((line) => line.fragments),
    Math.floor(multi.length * 0.2),
    size * 0.3,
  );
  const columns = found.slice(0, MAX_COLUMNS);
  const middles = lines.map(lineMiddle).sort((p, q) => p - q);
  const rows: number[] = [];
  for (let i = 1; i < middles.length; i += 1) rows.push((middles[i - 1]! + middles[i]!) / 2);
  return {
    grid: {
      ...box,
      columns: tidy(columns, box.left, box.right),
      rows: tidy(rows, box.top, box.bottom),
    },
    ruled: false,
    header: false,
    ...(found.length > MAX_COLUMNS ? { columnsFound: found.length + 1 } : {}),
  };
}

/** One decimal place is finer than anyone places a column by hand. */
export function roundPoints(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * The scale a page preview is drawn at: sharp on dense screens, at most 1,600
 * pixels wide and 4 million pixels in all, well inside what phones can draw.
 */
export function previewScale(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  return Math.max(0.05, Math.min(2, 1600 / width, Math.sqrt(4_000_000 / (width * height))));
}
