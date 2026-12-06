import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Long enough for thousands of items, short enough to keep in a shareable link. */
export const MAX_CHARS = 200_000;

export const fields = {
  pairs: field.text(s.pairs, s.sample, {
    multiline: true,
    mono: true,
    maxLength: MAX_CHARS,
    placeholder: s.pairsPlaceholder,
    help: s.pairsHelp,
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
