import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  dialect: field.select(
    s.dialect,
    { postgres: s.postgres, mysql: s.mysql, sqlite: s.sqlite, sqlserver: s.sqlserver },
    'postgres',
  ),
  split: field.select(
    s.split,
    {
      auto: s.splitAuto,
      lines: s.splitLines,
      commas: s.splitCommas,
      whitespace: s.splitWhitespace,
    },
    'auto',
  ),
  quote: field.segmented(s.quote, { auto: s.quoteAuto, text: s.quoteText }, 'auto'),
  unwrap: field.toggle(s.unwrap, true),
  dedupe: field.toggle(s.dedupe, true),
  sort: field.toggle(s.sort, false),
  column: field.text(s.column, '', { mono: true, maxLength: 200, help: s.columnHelp }),
  chunk: field.number(s.chunk, 0, { min: 0, max: 100000, step: 1, help: s.chunkHelp }),
  perLine: field.toggle(s.perLine, false),
} satisfies Fields;

export type InClauseOptions = FieldValues<typeof fields>;
