import { findColumn, readGrid } from '@/engines/csv-grid';
import { ToolError } from '@/lib/errors';
import { uniqueNames } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** A piece of a template: literal text, or a placeholder bound to a column (or the row number). */
export type Part = string | { column: number | 'row'; fallback: string | null };

export type Compiled = { parts: Part[]; placeholders: number };

export type Letter = {
  /** 1-based number of the data row the letter was made from. */
  row: number;
  /** File name for the zip, unique among the letters, ending in .txt. */
  name: string;
  text: string;
};

export type MergeResult = {
  letters: Letter[];
  /** Placeholders in the template, counted once each. */
  placeholders: number;
  /** Placeholders filled with nothing because the cell was empty and there was no fallback. */
  blanks: number;
};

/** More rows than a person would read through, and well inside what a zip can hold. */
export const MAX_ROWS = 10_000;
/** The merged letters are held in memory several times over (preview, combined file, zip). */
export const MAX_OUTPUT_CHARS = 32 * 1024 * 1024;

export const SEPARATORS: Readonly<Record<Options['separator'], string>> = {
  blank: '\n\n',
  dashed: `\n\n${'-'.repeat(40)}\n\n`,
  // A form feed: printed, or opened in most word processors, each letter starts a new page.
  page: '\n\f',
};

const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;
const ROW_NUMBER = '#';
const DEFAULT_FILE_NAME = code`letter-{{#}}`;

/**
 * Splits a template into text and placeholders. `{{ name }}` is the cell in the column called
 * name (matched exactly, then ignoring case; `#3` is the third column), `{{ name | text }}` uses
 * text when that cell is empty, and `{{#}}` is the row number.
 */
export function compile(template: string, headers: readonly string[]): Compiled {
  const parts: Part[] = [];
  let placeholders = 0;
  let last = 0;
  for (const match of template.matchAll(PLACEHOLDER)) {
    const inner = match[1] ?? '';
    const bar = inner.indexOf('|');
    const name = (bar < 0 ? inner : inner.slice(0, bar)).trim();
    const fallback = bar < 0 ? null : inner.slice(bar + 1).trim();
    if (!name) {
      const line = template.slice(0, match.index).split('\n').length;
      throw new ToolError(s.emptyPlaceholder, { detail: s.emptyPlaceholderDetail(line) });
    }
    if (match.index > last) parts.push(template.slice(last, match.index));
    parts.push({ column: name === ROW_NUMBER ? 'row' : findColumn(name, headers), fallback });
    placeholders += 1;
    last = match.index + match[0].length;
  }
  if (last < template.length) parts.push(template.slice(last));
  return { parts, placeholders };
}

/** Fills a compiled template with one row. */
export function fill(
  parts: readonly Part[],
  row: readonly string[],
  rowNumber: number,
): { text: string; blanks: number } {
  let text = '';
  let blanks = 0;
  for (const part of parts) {
    if (typeof part === 'string') {
      text += part;
      continue;
    }
    const value = part.column === 'row' ? String(rowNumber) : (row[part.column] ?? '');
    if (value.trim() === '' && part.fallback !== null) {
      text += part.fallback;
    } else {
      if (value === '') blanks += 1;
      text += value;
    }
  }
  return { text, blanks };
}

/** A name every operating system accepts, without the path separators a cell might contain. */
export function safeFileName(raw: string, rowNumber: number): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\.txt$/i, '')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 100)
    .trim();
  return `${cleaned || code`letter-${rowNumber}`}.txt`;
}

export async function mergeLetters(
  template: string,
  data: string,
  options: Options,
): Promise<MergeResult> {
  if (!template.trim()) throw new ToolError(s.needTemplate);
  if (!data.trim()) throw new ToolError(s.needData);
  const grid = await readGrid(data, { delimiter: options.delimiter, header: true });
  if (grid.rows.length === 0) throw new ToolError(s.noRows);
  if (grid.rows.length > MAX_ROWS) {
    throw new ToolError(s.tooManyRows(MAX_ROWS.toLocaleString('en-US')));
  }

  const body = compile(template, grid.headers);
  const nameParts = compile(options.fileName.trim() || DEFAULT_FILE_NAME, grid.headers).parts;

  const letters: Letter[] = [];
  const names: string[] = [];
  let blanks = 0;
  let total = 0;
  for (const [index, row] of grid.rows.entries()) {
    const rowNumber = index + 1;
    const filled = fill(body.parts, row, rowNumber);
    total += filled.text.length;
    if (total > MAX_OUTPUT_CHARS) throw new ToolError(s.tooLarge, { detail: s.tooLargeDetail });
    blanks += filled.blanks;
    letters.push({ row: rowNumber, name: '', text: filled.text });
    names.push(safeFileName(fill(nameParts, row, rowNumber).text, rowNumber));
  }
  const unique = uniqueNames(names);
  for (const [index, letter] of letters.entries()) letter.name = unique[index] ?? letter.name;
  return { letters, placeholders: body.placeholders, blanks };
}

/** Every letter in one text, in row order. */
export function combine(letters: readonly Letter[], separator: Options['separator']): string {
  return letters.map((letter) => letter.text).join(SEPARATORS[separator]);
}
