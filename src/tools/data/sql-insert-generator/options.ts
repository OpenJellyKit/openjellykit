import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  dialect: field.select(
    s.dialect,
    { postgres: s.postgres, mysql: s.mysql, sqlite: s.sqlite, sqlserver: s.sqlserver },
    'postgres',
  ),
  table: field.text(s.table, 'my_table', { mono: true, maxLength: 200, help: s.tableHelp }),
  delimiter: field.select(
    s.delimiter,
    {
      auto: s.delimiterAuto,
      tab: s.delimiterTab,
      comma: s.delimiterComma,
      semicolon: s.delimiterSemicolon,
      pipe: s.delimiterPipe,
    },
    'auto',
  ),
  header: field.toggle(s.header, true),
  columns: field.text(s.columns, '', {
    mono: true,
    maxLength: 4000,
    help: s.columnsHelp,
    when: (values) => !values.header,
  }),
  detectTypes: field.toggle(s.detectTypes, true),
  emptyAsNull: field.toggle(s.emptyAsNull, true),
  batchSize: field.number(s.batchSize, 100, { min: 1, max: 10000, step: 1 }),
  transaction: field.toggle(s.transaction, false),
} satisfies Fields;

export type InsertOptions = FieldValues<typeof fields>;
