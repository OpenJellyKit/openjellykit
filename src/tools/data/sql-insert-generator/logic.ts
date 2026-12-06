import { readGrid, splitColumnList } from '@/engines/csv-grid';
import { emitTable, SQLSERVER_MAX_ROWS_PER_INSERT } from '@/engines/sql-emit';
import { ToolError } from '@/lib/errors';
import type { InsertOptions } from './options';
import { s } from './strings';

export type { InsertOptions };

export type InsertResult = { output: string; summary: string };

export async function generateInserts(text: string, options: InsertOptions): Promise<InsertResult> {
  const grid = await readGrid(text, { delimiter: options.delimiter, header: options.header });
  if (grid.rows.length === 0) throw new ToolError(s.noRows);

  let columns = grid.headers;
  let listColumns = true;
  if (!options.header) {
    const named = splitColumnList(options.columns);
    if (named.length === 0) listColumns = false;
    else if (named.length !== grid.headers.length) {
      throw new ToolError(s.columnCountMismatch(named.length, grid.headers.length), {
        detail: s.columnCountDetail,
      });
    } else columns = named;
  }

  const rows = grid.rows.map((row) =>
    row.map((cell) => (options.emptyAsNull && cell === '' ? null : cell)),
  );
  const result = emitTable(
    {
      table: options.table,
      columns,
      rows,
      detectTypes: options.detectTypes,
      createTable: false,
      batchSize: options.batchSize,
      listColumns,
      transaction: options.transaction,
    },
    options.dialect,
  );
  const notes = [s.written(result.rows, result.inserts)];
  if (result.batchSize < options.batchSize) notes.push(s.capped(SQLSERVER_MAX_ROWS_PER_INSERT));
  return { output: result.sql, summary: notes.join(' ') };
}
