import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  template: field.select(
    s.template,
    { users: s.users, orders: s.orders, products: s.products, addresses: s.addresses },
    'users',
    { help: s.templateHelp },
  ),
  rows: field.number(s.rows, 10, { min: 1, max: 10_000, step: 1 }),
  format: field.segmented(
    s.format,
    { json: s.json, csv: s.csv, sql: s.sql, typescript: s.typescript },
    'json',
  ),
  name: field.text(s.name, 'records', {
    mono: true,
    maxLength: 64,
    when: (values) => values.format === 'sql' || values.format === 'typescript',
  }),
  seed: field.number(s.seed, 1, { min: 1, max: 999_999, step: 1, help: s.seedHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
