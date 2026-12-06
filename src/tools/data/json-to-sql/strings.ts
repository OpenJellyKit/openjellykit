import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json-to-sql', {
  table: 'Table name',
  tableHelp: 'A dot separates a schema from the table, as in sales.orders.',
  dialect: 'SQL dialect',
  generic: 'Standard SQL',
  postgres: 'PostgreSQL',
  mysql: 'MySQL or MariaDB',
  sqlite: 'SQLite',
  sqlserver: 'SQL Server',
  createTable: 'Include CREATE TABLE',
  batch: 'Rows per INSERT',
  oneRow: 'One',
  hundred: '100',
  thousand: '1,000',
  inputLabel: 'JSON',
  inputPlaceholder: 'Paste an array of JSON objects, one per row',
  outputLabel: 'SQL',
  summary: (rows: number, columns: number, statements: number) =>
    `${pluralize(rows, 'row')} and ${pluralize(columns, 'column')} in ${pluralize(statements, 'INSERT statement')}.`,
  noTable: 'Enter a table name.',
  badTable: 'Each part of the table name must have at least one character.',
  notRows: 'Provide an array of objects, one object per row, or a single object.',
  notRowsDetail: (type: string) => `This JSON is ${type}.`,
  emptyArray: 'The array is empty, so there are no rows to insert.',
  notAnObject: (row: number, type: string) => `Item ${row} of the array is ${type}, not an object.`,
  emptyKey: (row: number) => `Item ${row} has a key that is empty, which cannot be a column name.`,
  noColumns: 'None of the objects has any keys, so there are no columns to insert.',
  typeArray: 'an array',
  typeString: 'a string',
  typeNumber: 'a number',
  typeBoolean: 'true or false',
  typeNull: 'null',
  sample:
    '[\n  { "id": 1, "name": "Ana Lima", "email": "ana@example.com", "active": true, "balance": 120.5, "tags": ["vip"] },\n  { "id": 2, "name": "Bob O\'Neil", "email": null, "active": false, "balance": 0 },\n  { "id": 3, "name": "Chloé Dubois", "email": "chloe@example.com", "active": true, "balance": 87.25, "tags": [] }\n]',
});
