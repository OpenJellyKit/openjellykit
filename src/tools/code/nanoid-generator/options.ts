import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  length: field.number(s.length, 21, { min: 2, max: 256, step: 1 }),
  alphabet: field.select(
    s.alphabet,
    {
      urlSafe: s.urlSafe,
      alphanumeric: s.alphanumeric,
      lowercase: s.lowercase,
      hex: s.hex,
      digits: s.digits,
      unambiguous: s.unambiguous,
      custom: s.custom,
    },
    'urlSafe',
  ),
  custom: field.text(s.customAlphabet, '', {
    mono: true,
    maxLength: 1024,
    placeholder: s.customPlaceholder,
    help: s.customHelp,
    when: (values) => values.alphabet === 'custom',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
