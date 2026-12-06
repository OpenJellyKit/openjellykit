import { readGrid } from '@/engines/csv-grid';
import { emitTable, SQLSERVER_MAX_ROWS_PER_INSERT } from '@/engines/sql-emit';
import type { CsvToSqlOptions } from './options';
import { s } from './strings';

export type { CsvToSqlOptions };

export type CsvToSqlResult = { output: string; summary: string };

export async function csvToSql(csv: string, options: CsvToSqlOptions): Promise<CsvToSqlResult> {
  const grid = await readGrid(csv, { delimiter: options.delimiter, header: options.header });
  const rows = grid.rows.map((row) =>
    row.map((cell) => (options.emptyAsNull && cell === '' ? null : cell)),
  );
  const result = emitTable(
    {
      table: options.table,
      columns: grid.headers,
      rows,
      detectTypes: options.detectTypes,
      createTable: options.createTable,
      batchSize: options.batchSize,
    },
    options.dialect,
  );
  const notes = [s.written(result.rows, result.columns.length, result.inserts)];
  if (grid.ragged > 0) notes.push(s.ragged(grid.ragged));
  if (result.batchSize < options.batchSize) notes.push(s.capped(SQLSERVER_MAX_ROWS_PER_INSERT));
  return { output: result.sql, summary: notes.join(' ') };
}
