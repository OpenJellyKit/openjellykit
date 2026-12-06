import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  number: field.text(s.number, '2147483647', {
    mono: true,
    inputMode: 'numeric',
    maxLength: 160,
    help: s.numberHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
