/**
 * CSV key engine: picks key columns in a table and groups or matches rows by the values in them.
 *
 * For the CSV tools that line rows up by a key (join, compare) or split them by one (split into
 * files, stratified samples). It works on the plain tables `@/engines/csv-grid` reads, so it never
 * parses text itself. Keys are compared after the normalisation the caller asks for: surrounding
 * spaces trimmed, case folded. A key of several columns is matched on every column at once.
 */
import { findColumn, splitColumnList } from '@/engines/csv-grid';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type KeyOptions = {
  /** Compare keys with upper and lower case kept apart. */
  caseSensitive: boolean;
  /** Ignore spaces before and after each key cell. */
  trim: boolean;
};

/**
 * Reads a list of column references (names, or positions such as `#2`, separated by commas) into
 * 0-based indexes, in the order written and without repeats. Throws when the list is empty or names
 * a column the table does not have.
 */
export function resolveKeyColumns(refs: string, headers: readonly string[]): number[] {
  const list = splitColumnList(refs);
  if (list.length === 0) throw new ToolError(s.noKey);
  const indexes: number[] = [];
  for (const ref of list) {
    const index = findColumn(ref, headers);
    if (!indexes.includes(index)) indexes.push(index);
  }
  return indexes;
}

/** One key cell as it is compared. */
export function normalizeCell(cell: string, options: KeyOptions): string {
  const trimmed = options.trim ? cell.trim() : cell;
  return options.caseSensitive ? trimmed : trimmed.toLowerCase();
}

/**
 * The comparable key of a row. One column gives its normalised cell; several give an encoding in
 * which no two different lists of cells can collide, whatever characters the cells hold.
 */
export function rowKey(
  row: readonly string[],
  columns: readonly number[],
  options: KeyOptions,
): string {
  if (columns.length === 1) return normalizeCell(row[columns[0] ?? 0] ?? '', options);
  return JSON.stringify(columns.map((index) => normalizeCell(row[index] ?? '', options)));
}

/** True when every key cell of the row is empty (after trimming, when asked). */
export function isBlankKey(
  row: readonly string[],
  columns: readonly number[],
  options: KeyOptions,
): boolean {
  return columns.every((index) => normalizeCell(row[index] ?? '', options) === '');
}

/**
 * The indexes of the rows that share each key, keys in the order they first appear and rows in
 * table order. A Map, so a key such as `__proto__` is an ordinary key.
 */
export function groupRows(
  rows: readonly (readonly string[])[],
  columns: readonly number[],
  options: KeyOptions,
): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  rows.forEach((row, index) => {
    const key = rowKey(row, columns, options);
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  });
  return groups;
}

/** How many keys occur on more than one row, and how many rows those keys cover. */
export function countDuplicates(groups: ReadonlyMap<string, readonly number[]>): {
  keys: number;
  rows: number;
} {
  let keys = 0;
  let rows = 0;
  for (const group of groups.values()) {
    if (group.length > 1) {
      keys += 1;
      rows += group.length;
    }
  }
  return { keys, rows };
}
