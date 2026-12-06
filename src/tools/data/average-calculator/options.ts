import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Long enough for tens of thousands of values, short enough to keep in a shareable link. */
export const MAX_CHARS = 200_000;

export const fields = {
  numbers: field.text(s.numbers, '72, 85, 91, 85, 64, 78, 85, 90, 69, 88', {
    multiline: true,
    mono: true,
    maxLength: MAX_CHARS,
    placeholder: s.numbersPlaceholder,
    help: s.numbersHelp,
  }),
  decimals: field.select(
    s.decimals,
    {
      auto: s.auto,
      '0': s.places(0),
      '1': s.places(1),
      '2': s.places(2),
      '3': s.places(3),
      '4': s.places(4),
    },
    'auto',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
