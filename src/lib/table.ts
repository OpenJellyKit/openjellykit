/**
 * A table as text: tab-separated for the clipboard, CSV for a file. Both are
 * made here, on the device, from the rows already on the page.
 *
 * A spreadsheet runs a cell that starts with `=`, `+`, `-` or `@` as a
 * formula. A table can hold text that came from a file somebody else wrote,
 * so such a cell is given a leading apostrophe, which makes a spreadsheet
 * read it as text. Plain numbers ("-12.50", "+3%") are left as they are.
 */
import { code } from './strings';

export type TableData = {
  columns: readonly string[];
  rows: readonly (readonly string[])[];
};

/** A number as people write one: a sign, a currency sign, digits, then a unit in letters. */
const NUMBER_LIKE = /^[+-]?\p{Sc}?\d[\d\s.,]*(?:\s?[\p{L}\p{Sc}%°µ/ ]*)?$/u;
const STARTS_A_FORMULA = /^[=+\-@\t\r]/;

/** The cell as a spreadsheet can take it without running it. */
export function guardCell(cell: string): string {
  if (!STARTS_A_FORMULA.test(cell)) return cell;
  if ((cell.startsWith('+') || cell.startsWith('-')) && NUMBER_LIKE.test(cell)) return cell;
  return code`'${cell}`;
}

/**
 * Tab-separated text, one row to a line, header first. It pastes into a
 * spreadsheet as cells. Tabs and line breaks inside a cell become spaces,
 * because the format has no way to quote them.
 */
export function toTsv(table: TableData): string {
  const line = (cells: readonly string[]) =>
    cells.map((cell) => guardCell(cell.replace(/[\t\r\n]+/g, ' '))).join('\t');
  return [line(table.columns), ...table.rows.map(line)].join('\n');
}

function csvCell(cell: string): string {
  const guarded = guardCell(cell);
  return /[",\r\n]/.test(guarded) || /^\s|\s$/.test(guarded)
    ? code`"${guarded.replaceAll('"', '""')}"`
    : guarded;
}

/** CSV as RFC 4180 describes it: commas, CRLF line ends, quotes doubled inside quoted cells. */
export function toCsv(table: TableData): string {
  const line = (cells: readonly string[]) => cells.map(csvCell).join(',');
  return [line(table.columns), ...table.rows.map(line)].map((row) => `${row}\r\n`).join('');
}

/**
 * The CSV as a file. It starts with a byte-order mark: without one, a
 * spreadsheet reads the file in the system's old encoding and turns "€" and
 * accented letters into nonsense.
 */
export function csvBlob(table: TableData): Blob {
  return new Blob(['﻿', toCsv(table)], { type: code`text/csv;charset=utf-8` });
}

/** "Year by year" -> "year-by-year.csv". A table with no title is "table.csv". */
export function csvFileName(title?: string): string {
  const stem = [
    ...(title ?? '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, ''),
  ]
    .slice(0, 60)
    .join('')
    .replace(/-+$/, '');
  return code`${stem || 'table'}.csv`;
}
