import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  direction: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  digits: field.segmented(s.digits, { plain: s.plainDigits, radio: s.radioDigits }, 'plain', {
    when: (v) => v.direction === 'encode',
  }),
  wordCase: field.segmented(
    s.wordCase,
    { title: s.titleCase, upper: s.upperCase, lower: s.lowerCase },
    'title',
    { when: (v) => v.direction === 'encode' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
