import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { rows: s.modeRows, column: s.modeColumn }, 'rows'),
  rows: field.number(s.rows, 1000, {
    min: 1,
    max: 10_000_000,
    step: 1,
    help: s.rowsHelp,
    when: (v) => v.mode === 'rows',
  }),
  column: field.text(s.column, '', {
    mono: true,
    maxLength: 500,
    placeholder: s.columnPlaceholder,
    help: s.columnHelp,
    when: (v) => v.mode === 'column',
  }),
  header: field.toggle(s.header, true, { help: s.headerHelp }),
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
} satisfies Fields;

export type SplitOptions = FieldValues<typeof fields>;
