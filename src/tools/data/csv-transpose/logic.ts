import { readGrid, writeGrid } from '@/engines/csv-grid';
import { DELIMITER_CHARS, writeTable, type DelimiterName } from '@/engines/csv-table';
import type { TransposeOptions } from './options';
import { s } from './strings';

export type { TransposeOptions };

export type TransposeResult = { output: string; summary: string };

/** Turns the table so that row r, column c becomes row c, column r. Missing cells become empty. */
export function transposeRows(rows: readonly (readonly string[])[], width: number): string[][] {
  const out: string[][] = [];
  for (let column = 0; column < width; column += 1) {
    const line = new Array<string>(rows.length);
    for (let row = 0; row < rows.length; row += 1) line[row] = rows[row]?.[column] ?? '';
    out.push(line);
  }
  return out;
}

export async function transposeCsv(
  csv: string,
  options: TransposeOptions,
): Promise<TransposeResult> {
  // Read with the first row as a header only to learn which rows differ in length from it; the
  // first row is then turned into the first column like any other.
  const grid = await readGrid(csv, { delimiter: options.delimiter, header: true });
  const rows = [grid.original ?? [], ...grid.rows];
  const width = grid.headers.length;
  const out = transposeRows(rows, width);
  const summary = s.transposed(rows.length, width, out.length, rows.length);
  // One input row gives one output column, where an empty cell written bare is a blank line that
  // readers skip; this writer quotes it.
  const name = (Object.keys(DELIMITER_CHARS) as DelimiterName[]).find(
    (key) => DELIMITER_CHARS[key] === grid.delimiter,
  );
  return {
    output:
      rows.length === 1 && name
        ? writeTable(out, { delimiter: name })
        : await writeGrid(null, out, grid.delimiter),
    summary: grid.ragged > 0 ? `${summary} ${s.padded(grid.ragged)}` : summary,
  };
}
