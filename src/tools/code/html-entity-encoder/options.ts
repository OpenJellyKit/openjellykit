import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  direction: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  mode: field.segmented(
    s.mode,
    { minimal: s.minimal, named: s.named, numeric: s.numeric },
    'minimal',
    { help: s.modeHelp, when: (values) => values.direction === 'encode' },
  ),
  base: field.segmented(s.numberBase, { decimal: s.decimal, hex: s.hex }, 'decimal', {
    when: (values) => values.direction === 'encode',
  }),
  quotes: field.toggle(s.quotes, true, {
    help: s.quotesHelp,
    when: (values) => values.direction === 'encode',
  }),
  keepMarkup: field.toggle(s.keepMarkup, false, {
    help: s.keepMarkupHelp,
    when: (values) => values.direction === 'decode',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
