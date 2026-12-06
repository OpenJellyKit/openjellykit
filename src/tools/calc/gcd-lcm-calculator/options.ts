import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** About 100 numbers of 300 digits each. */
export const MAX_LENGTH = 32_000;

export const fields = {
  numbers: field.text(s.numbers, '1071, 462, 2142', {
    multiline: true,
    mono: true,
    maxLength: MAX_LENGTH,
    placeholder: s.numbersPlaceholder,
    help: s.numbersHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
