import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/sql-insert-generator', {
  dialect: 'Database',
  postgres: 'PostgreSQL',
  mysql: 'MySQL',
  sqlite: 'SQLite',
  sqlserver: 'SQL Server',
  table: 'Table name',
  tableHelp: 'Use a dot for a schema, as in sales.orders.',
  delimiter: 'Columns separated by',
  delimiterAuto: 'Detect automatically',
  delimiterTab: 'Tab (pasted from a spreadsheet)',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterPipe: 'Pipe |',
  header: 'First row holds the column names',
  columns: 'Column names',
  columnsHelp: 'Separated by commas. Leave empty to list no columns.',
  detectTypes: 'Write numbers and booleans unquoted',
  emptyAsNull: 'Empty cells become NULL',
  batchSize: 'Rows per INSERT',
  transaction: 'Wrap in a transaction',
  inputLabel: 'Rows',
  inputPlaceholder: 'Paste rows copied from a spreadsheet, or CSV',
  resultLabel: 'SQL',
  sample:
    'sku\tname\tprice\tin_stock\tadded\n' +
    'TEA-001\tSencha, loose leaf\t8.50\ttrue\t2026-02-11\n' +
    'TEA-002\tAssam "Breakfast"\t6.25\ttrue\t2026-02-11\n' +
    "TEA-003\tRooibos d'été\t7.00\tfalse\t2026-02-14\n" +
    'TEA-004\tGenmaicha\t\ttrue\t2026-02-20',
  written: (rows: number, inserts: number) =>
    `${pluralize(rows, 'row')} written in ${pluralize(inserts, 'INSERT statement')}.`,
  noRows: 'There are no rows to insert below the column names.',
  columnCountMismatch: (named: number, widest: number) =>
    `${pluralize(named, 'column name')} given, but the widest row has ${pluralize(widest, 'value')}.`,
  columnCountDetail: 'List one name per column, or leave the names empty.',
  capped: (size: number) =>
    `SQL Server takes at most ${size} rows per INSERT, so batches were cut to that.`,
});
