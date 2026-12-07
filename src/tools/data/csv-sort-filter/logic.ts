import { findColumn, readGrid, splitColumnList, writeGrid } from '@/engines/csv-grid';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { SortFilterOptions } from './options';
import { s } from './strings';

export type { SortFilterOptions };

export type SortFilterResult = { output: string; summary: string; kept: number; total: number };

export type Operator =
  | 'eq'
  | 'ne'
  | 'gt'
  | 'ge'
  | 'lt'
  | 'le'
  | 'contains'
  | 'notContains'
  | 'startsWith'
  | 'endsWith'
  | 'empty'
  | 'notEmpty';

export type Condition = { column: number; operator: Operator; value: string };
export type SortKey = { column: number; descending: boolean };

// Longest first, so ">=" is not read as ">" followed by "=5".
const OPERATORS: [string, Operator][] = [
  [code`is not empty`, 'notEmpty'],
  [code`not contains`, 'notContains'],
  [code`starts with`, 'startsWith'],
  [code`ends with`, 'endsWith'],
  [code`is empty`, 'empty'],
  [code`!contains`, 'notContains'],
  [code`contains`, 'contains'],
  ['>=', 'ge'],
  ['<=', 'le'],
  ['!=', 'ne'],
  ['<>', 'ne'],
  ['==', 'eq'],
  ['=', 'eq'],
  ['>', 'gt'],
  ['<', 'lt'],
];

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function asNumber(text: string): number | null {
  const trimmed = text.trim();
  return NUMBER.test(trimmed) ? Number(trimmed) : null;
}

const INTEGER = /^[+-]?\d+$/;

/**
 * Orders two numeric cells. Integers too long for a float (ids of 17 digits or more) would read as
 * equal, so a tie between two whole numbers is settled exactly.
 */
function compareNumbers(a: string, b: string, x: number, y: number): number {
  if (x !== y) return x < y ? -1 : 1;
  const p = a.trim();
  const q = b.trim();
  if (!INTEGER.test(p) || !INTEGER.test(q)) return 0;
  const exactA = BigInt(p);
  const exactB = BigInt(q);
  return exactA === exactB ? 0 : exactA < exactB ? -1 : 1;
}

function unquote(text: string): string {
  const mark = text[0];
  if (text.length >= 2 && (mark === '"' || mark === "'") && text.endsWith(mark)) {
    return text.slice(1, -1);
  }
  return text;
}

/** Finds which column a condition line starts with, and where the rest of the line begins. */
function leadingColumn(line: string, headers: readonly string[]): { column: number; rest: string } {
  if (line.startsWith('"')) {
    const close = line.indexOf('"', 1);
    if (close > 0) {
      return { column: findColumn(line.slice(1, close), headers), rest: line.slice(close + 1) };
    }
  }
  // The longest header the line starts with wins, so "total tax" beats "total".
  const folded = line.toLowerCase();
  let best = -1;
  let bestLength = 0;
  headers.forEach((name, index) => {
    const key = name.trim().toLowerCase();
    if (key.length <= bestLength || !folded.startsWith(key)) return;
    const next = line[key.length];
    if (next === undefined || /[\s<>=!]/.test(next)) {
      best = index;
      bestLength = key.length;
    }
  });
  if (best >= 0) return { column: best, rest: line.slice(bestLength) };
  const word = /^[^\s<>=!]+/.exec(line)?.[0] ?? line;
  return { column: findColumn(word, headers), rest: line.slice(word.length) };
}

export function parseConditions(text: string, headers: readonly string[]): Condition[] {
  const conditions: Condition[] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    const number = index + 1;
    let column: number;
    let rest: string;
    try {
      ({ column, rest } = leadingColumn(line, headers));
    } catch (error) {
      if (error instanceof ToolError) {
        throw new ToolError(s.onLine(number, error.message), { detail: error.detail });
      }
      throw error;
    }
    const tail = rest.trim();
    const lower = tail.toLowerCase();
    const found = OPERATORS.find(([token]) => {
      if (!lower.startsWith(token)) return false;
      // A word operator must end at a space or the end, so "containsX" is not "contains".
      return (
        !/[a-z]$/.test(token) || tail.length === token.length || /\s/.test(tail[token.length] ?? '')
      );
    });
    if (!found) throw new ToolError(s.noOperator(number, line), { detail: s.operatorsAre });
    const [token, operator] = found;
    const value = unquote(tail.slice(token.length).trim());
    if (
      value === '' &&
      operator !== 'empty' &&
      operator !== 'notEmpty' &&
      operator !== 'eq' &&
      operator !== 'ne'
    ) {
      throw new ToolError(s.noValue(number, token));
    }
    conditions.push({ column, operator, value });
  });
  return conditions;
}

export function parseSort(text: string, headers: readonly string[]): SortKey[] {
  return splitColumnList(text).map((item) => {
    const direction = /\s+(asc|ascending|desc|descending)$/i.exec(item);
    const name = direction ? item.slice(0, direction.index) : item;
    // A column that is really called "x desc" still wins over reading "desc" as a direction.
    if (direction && headers.some((header) => header.trim().toLowerCase() === item.toLowerCase())) {
      return { column: findColumn(item, headers), descending: false };
    }
    return {
      column: findColumn(name, headers),
      descending: direction ? (direction[1] ?? '').toLowerCase().startsWith('desc') : false,
    };
  });
}

/**
 * Compares two cells the way a person expects: as numbers when both are numbers, otherwise as
 * text with digit runs compared by value ("item 9" before "item 10"). Empty cells come last.
 */
export function compareCells(a: string, b: string, collator: Intl.Collator): number {
  const aEmpty = a.trim() === '';
  const bEmpty = b.trim() === '';
  if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
  const x = asNumber(a);
  const y = asNumber(b);
  if (x !== null && y !== null) return compareNumbers(a, b, x, y);
  return collator.compare(a, b);
}

function test(
  cell: string,
  condition: Condition,
  collator: Intl.Collator,
  fold: (t: string) => string,
): boolean {
  const { operator, value } = condition;
  switch (operator) {
    case 'empty':
      return cell.trim() === '';
    case 'notEmpty':
      return cell.trim() !== '';
    case 'contains':
      return fold(cell).includes(fold(value));
    case 'notContains':
      return !fold(cell).includes(fold(value));
    case 'startsWith':
      return fold(cell).startsWith(fold(value));
    case 'endsWith':
      return fold(cell).endsWith(fold(value));
    default: {
      const x = asNumber(cell);
      const y = asNumber(value);
      const numeric = x !== null && y !== null;
      const order = numeric
        ? compareNumbers(cell, value, x, y)
        : collator.compare(cell.trim(), value);
      const same = numeric ? order === 0 : fold(cell.trim()) === fold(value);
      if (operator === 'eq') return same;
      if (operator === 'ne') return !same;
      // Text that is not a number never passes a numeric comparison against a number.
      if (cell.trim() === '' || (y !== null && x === null)) return false;
      if (operator === 'gt') return order > 0;
      if (operator === 'ge') return order >= 0;
      if (operator === 'lt') return order < 0;
      return order <= 0;
    }
  }
}

export async function sortFilter(
  csv: string,
  options: SortFilterOptions,
): Promise<SortFilterResult> {
  const grid = await readGrid(csv, { delimiter: options.delimiter, header: options.header });
  const conditions = parseConditions(options.filters, grid.headers);
  const keys = parseSort(options.sort, grid.headers);
  const collator = new Intl.Collator('en', {
    numeric: true,
    sensitivity: options.caseSensitive ? 'variant' : 'accent',
  });
  const fold = options.caseSensitive ? (t: string) => t : (t: string) => t.toLowerCase();

  const rows =
    conditions.length === 0
      ? [...grid.rows]
      : grid.rows.filter((row) => {
          const results = conditions.map((condition) =>
            test(row[condition.column] ?? '', condition, collator, fold),
          );
          return options.match === 'all' ? results.every(Boolean) : results.some(Boolean);
        });

  if (keys.length > 0) {
    rows.sort((a, b) => {
      for (const key of keys) {
        const order = compareCells(a[key.column] ?? '', b[key.column] ?? '', collator);
        // Empty cells stay last whichever way the column is sorted.
        const emptyInvolved =
          (a[key.column] ?? '').trim() === '' || (b[key.column] ?? '').trim() === '';
        if (order !== 0) return key.descending && !emptyInvolved ? -order : order;
      }
      return 0;
    });
  }

  const notes = [s.kept(rows.length, grid.rows.length)];
  if (keys.length > 0) notes.push(s.sorted(keys.length));
  return {
    output: await writeGrid(grid.original, rows, grid.delimiter),
    summary: notes.join(' '),
    kept: rows.length,
    total: grid.rows.length,
  };
}
