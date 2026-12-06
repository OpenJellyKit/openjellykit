import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-to-sql', {
  dialect: 'Database',
  postgres: 'PostgreSQL',
  mysql: 'MySQL',
  sqlite: 'SQLite',
  sqlserver: 'SQL Server',
  table: 'Table name',
  tableHelp: 'Use a dot for a schema, as in sales.orders.',
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',
  header: 'First row is a header',
  detectTypes: 'Infer column types',
  detectTypesHelp: 'Off writes every column as text.',
  createTable: 'Include CREATE TABLE',
  emptyAsNull: 'Empty cells become NULL',
  batchSize: 'Rows per INSERT',
  inputLabel: 'CSV',
  inputPlaceholder: 'Paste CSV here, or drop a file',
  resultLabel: 'SQL',
  written: (rows: number, columns: number, inserts: number) =>
    `${pluralize(rows, 'row')} and ${pluralize(columns, 'column')} written in ${pluralize(inserts, 'INSERT statement')}.`,
  ragged: (rows: number) =>
    `${pluralize(rows, 'row')} had a different number of fields than the header; missing cells were left empty.`,
  capped: (size: number) =>
    `SQL Server takes at most ${size} rows per INSERT, so batches were cut to that.`,
});
