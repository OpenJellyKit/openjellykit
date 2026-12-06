import { findColumn, readEscapes, readGrid, splitColumnList, writeGrid } from '@/engines/csv-grid';
import { ToolError } from '@/lib/errors';
import type { MergeOptions } from './options';
import { s } from './strings';

export type { MergeOptions };

export type MergeResult = { output: string; summary: string };

/** A name not already among `taken`: `merged`, then `merged_2`… */
function freeName(name: string, taken: readonly string[]): string {
  const used = new Set(taken);
  let candidate = name;
  for (let copy = 2; used.has(candidate); copy += 1) candidate = `${name}_${copy}`;
  return candidate;
}

export async function mergeColumns(csv: string, options: MergeOptions): Promise<MergeResult> {
  const grid = await readGrid(csv, { delimiter: options.delimiter, header: options.header });
  const picked = splitColumnList(options.columns).map((ref) => findColumn(ref, grid.headers));
  if (picked.length < 2) throw new ToolError(s.needTwo);

  const separator = readEscapes(options.separator);
  const chosen = new Set(picked);
  const first = Math.min(...picked);
  const keepIndexes = grid.headers
    .map((_, index) => index)
    .filter((index) => options.keep || !chosen.has(index));
  // Where the new column goes among the columns that remain.
  const at =
    options.position === 'end' ? keepIndexes.length : keepIndexes.filter((i) => i < first).length;

  const join = (row: readonly string[]) => {
    const parts = picked.map((index) => {
      const cell = row[index] ?? '';
      return options.trim ? cell.trim() : cell;
    });
    return (options.skipEmpty ? parts.filter((part) => part !== '') : parts).join(separator);
  };
  const rows = grid.rows.map((row) => {
    const kept = keepIndexes.map((index) => row[index] ?? '');
    kept.splice(at, 0, join(row));
    return kept;
  });

  let header: string[] | null = null;
  if (grid.original) {
    const original = grid.original;
    const kept = keepIndexes.map((index) => original[index] ?? '');
    const name = freeName(options.name.trim() || s.defaultName, kept);
    kept.splice(at, 0, name);
    header = kept;
  }

  return {
    output: await writeGrid(header, rows, grid.delimiter),
    summary: s.merged(picked.length, rows.length),
  };
}
