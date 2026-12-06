import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  a: field.text(s.dividend, '-17', { mono: true, maxLength: 1200, help: s.integerHelp }),
  n: field.text(s.divisor, '5', { mono: true, maxLength: 1200 }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
