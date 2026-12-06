import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  delimiter: field.select(
    s.delimiter,
    { auto: s.detect, comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'auto',
  ),
  quoting: field.segmented(s.quoting, { minimal: s.quoteMinimal, all: s.quoteAll }, 'minimal'),
  trim: field.toggle(s.trim, true),
  rowLength: field.select(s.rowLength, { pad: s.rowPad, fit: s.rowFit, keep: s.rowKeep }, 'pad', {
    help: s.rowLengthHelp,
  }),
  lineEnding: field.segmented(s.lineEnding, { lf: s.lf, crlf: s.crlf }, 'lf'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
