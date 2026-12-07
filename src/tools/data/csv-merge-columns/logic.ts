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

  const outWidth = keepIndexes.length + 1;
  const trimCells = options.trim;
  const skipEmpty = options.skipEmpty;
  const pickedCount = picked.length;

  const join = (row: readonly string[]) => {
    const parts: string[] = [];
    for (let i = 0; i < pickedCount; i += 1) {
      let cell = row[picked[i]!] ?? '';
      if (trimCells) cell = cell.trim();
      if (!skipEmpty || cell !== '') parts.push(cell);
    }
    return parts.join(separator);
  };

  const rows = new Array<string[]>(grid.rows.length);
  for (let r = 0; r < grid.rows.length; r += 1) {
    const row = grid.rows[r]!;
    const out = new Array<string>(outWidth);
    for (let k = 0; k < at; k += 1) out[k] = row[keepIndexes[k]!] ?? '';
    out[at] = join(row);
    for (let k = at; k < keepIndexes.length; k += 1) out[k + 1] = row[keepIndexes[k]!] ?? '';
    rows[r] = out;
  }

  let header: string[] | null = null;
  if (grid.original) {
    const original = grid.original;
    const keptNames = new Array<string>(keepIndexes.length);
    for (let k = 0; k < keepIndexes.length; k += 1) keptNames[k] = original[keepIndexes[k]!] ?? '';
    const name = freeName(options.name.trim() || s.defaultName, keptNames);
    const outHeader = new Array<string>(outWidth);
    for (let k = 0; k < at; k += 1) outHeader[k] = keptNames[k]!;
    outHeader[at] = name;
    for (let k = at; k < keepIndexes.length; k += 1) outHeader[k + 1] = keptNames[k]!;
    header = outHeader;
  }

  return {
    output: await writeGrid(header, rows, grid.delimiter),
    summary: s.merged(picked.length, rows.length),
  };
}
