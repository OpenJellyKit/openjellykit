import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  number: field.text(s.number, '1234.56', {
    help: s.numberHelp,
    inputMode: 'decimal',
    maxLength: 200,
    mono: true,
  }),
  form: field.segmented(s.form, { cardinal: s.cardinal, ordinal: s.ordinal }, 'cardinal'),
  style: field.segmented(s.style, { us: s.american, uk: s.british }, 'us'),
  letterCase: field.select(
    s.letterCase,
    { lower: s.lower, sentence: s.sentence, upper: s.upper },
    'lower',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
