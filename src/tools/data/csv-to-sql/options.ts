import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  dialect: field.select(
    s.dialect,
    { postgres: s.postgres, mysql: s.mysql, sqlite: s.sqlite, sqlserver: s.sqlserver },
    'postgres',
  ),
  table: field.text(s.table, 'imported_rows', { mono: true, maxLength: 200, help: s.tableHelp }),
  delimiter: field.select(
    s.delimiter,
    {
      auto: s.delimiterAuto,
      comma: s.delimiterComma,
      semicolon: s.delimiterSemicolon,
      tab: s.delimiterTab,
      pipe: s.delimiterPipe,
    },
    'auto',
  ),
  header: field.toggle(s.header, true),
  detectTypes: field.toggle(s.detectTypes, true, { help: s.detectTypesHelp }),
  createTable: field.toggle(s.createTable, true),
  emptyAsNull: field.toggle(s.emptyAsNull, true),
  batchSize: field.number(s.batchSize, 500, { min: 1, max: 10000, step: 1 }),
} satisfies Fields;

export type CsvToSqlOptions = FieldValues<typeof fields>;
