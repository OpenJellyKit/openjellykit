import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_CUSTOM_INPUT, MAX_LENGTH, MIN_LENGTH } from './limits';
import { s } from './strings';

export const fields = {
  charset: field.select(
    s.characters,
    {
      alphanumeric: s.alphanumeric,
      letters: s.letters,
      lowercase: s.lowercase,
      uppercase: s.uppercase,
      digits: s.digits,
      hex: s.hex,
      hexUpper: s.hexUpper,
      base58: s.base58,
      urlSafe: s.urlSafe,
      custom: s.custom,
    },
    'alphanumeric',
  ),
  custom: field.text(s.customSet, '', {
    mono: true,
    placeholder: s.customPlaceholder,
    maxLength: MAX_CUSTOM_INPUT,
    help: s.customHelp,
    when: (values) => values.charset === 'custom',
  }),
  length: field.number(s.length, 24, { min: MIN_LENGTH, max: MAX_LENGTH, step: 1, unit: s.unit }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
