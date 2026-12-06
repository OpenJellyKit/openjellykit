import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

export const fields = {
  table: field.text(s.table, code`items`, { mono: true, maxLength: 200, help: s.tableHelp }),
  dialect: field.select(
    s.dialect,
    {
      generic: s.generic,
      postgres: s.postgres,
      mysql: s.mysql,
      sqlite: s.sqlite,
      sqlserver: s.sqlserver,
    },
    'generic',
  ),
  createTable: field.toggle(s.createTable, true),
  batch: field.segmented(s.batch, { '1': s.oneRow, '100': s.hundred, '1000': s.thousand }, '1'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
