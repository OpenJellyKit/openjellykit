import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  output: field.segmented(s.output, { unique: s.unique, report: s.report }, 'unique'),
  keyColumns: field.text(s.keyColumns, '', {
    placeholder: s.keyColumnsPlaceholder,
    help: s.keyColumnsHelp,
  }),
  ignoreCase: field.toggle(s.ignoreCase, false),
  trim: field.toggle(s.trim, true),
  header: field.toggle(s.header, true),
  delimiter: field.select(
    s.delimiter,
    { auto: s.detect, comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'auto',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
