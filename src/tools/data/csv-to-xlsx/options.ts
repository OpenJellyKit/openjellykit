import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  layout: field.segmented(s.layout, { sheets: s.oneWorkbook, separate: s.separate }, 'sheets'),
  delimiter: field.select(
    s.delimiter,
    { auto: s.auto, comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'auto',
  ),
  types: field.segmented(s.types, { detect: s.detect, text: s.text }, 'detect', {
    help: s.typesHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
