import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_COINS, MAX_NOTATION } from './logic';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { dice: s.dice, coins: s.coins }, 'dice'),
  notation: field.text(s.notation, '2d6', {
    mono: true,
    maxLength: MAX_NOTATION,
    help: s.notationHelp,
    when: (values) => values.mode === 'dice',
  }),
  coins: field.number(s.coinCount, 1, {
    min: 1,
    max: MAX_COINS,
    step: 1,
    when: (values) => values.mode === 'coins',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
