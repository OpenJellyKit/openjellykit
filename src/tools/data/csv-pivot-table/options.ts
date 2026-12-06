import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  rows: field.text(s.rows, '', {
    mono: true,
    maxLength: 2000,
    placeholder: s.rowsPlaceholder,
    help: s.rowsHelp,
  }),
  columns: field.text(s.columns, '', {
    mono: true,
    maxLength: 2000,
    placeholder: s.columnsPlaceholder,
    help: s.columnsHelp,
  }),
  values: field.text(s.values, '', {
    mono: true,
    maxLength: 500,
    placeholder: s.valuesPlaceholder,
    help: s.valuesHelp,
  }),
  aggregate: field.select(
    s.aggregate,
    { sum: s.sum, count: s.count, average: s.average, min: s.min, max: s.max },
    'sum',
  ),
  totals: field.toggle(s.totals, true),
  output: field.select(
    s.output,
    { csv: s.csv, tsv: s.tsv, markdown: s.markdown, text: s.textTable },
    'csv',
  ),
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
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
