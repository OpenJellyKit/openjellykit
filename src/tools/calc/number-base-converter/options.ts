import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_DIGITS } from './limits';
import { s } from './strings';

export const fields = {
  number: field.text(s.number, '255', {
    help: s.numberHelp,
    mono: true,
    maxLength: MAX_DIGITS + 8,
  }),
  from: field.select(
    s.from,
    {
      '2': s.binary,
      '8': s.octal,
      '10': s.decimal,
      '16': s.hexadecimal,
      other: s.otherBase,
    },
    '10',
  ),
  fromBase: field.number(s.fromBase, 36, {
    min: 2,
    max: 36,
    step: 1,
    when: (values) => values.from === 'other',
  }),
  alsoShow: field.number(s.alsoShow, 36, { min: 2, max: 36, step: 1, help: s.alsoShowHelp }),
  uppercase: field.toggle(s.uppercase, false),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
