import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/sql-emit', {
  noTableName: 'Enter a table name.',
  badTableName: 'A table name cannot have an empty part between dots.',
  noColumns: 'There are no columns to write.',
  nulInText: 'A value contains a NUL character, which SQL text cannot hold.',
  nulDetail: (row: number, column: string) => `Row ${row}, column “${column}”.`,
});
