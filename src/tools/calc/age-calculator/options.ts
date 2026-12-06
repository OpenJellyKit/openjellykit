import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  birth: field.text(s.birthDate, '1990-06-15', {
    mono: true,
    placeholder: s.datePlaceholder,
    help: s.dateHelp,
    maxLength: 32,
  }),
  asOf: field.text(s.asOf, '', {
    mono: true,
    placeholder: s.asOfPlaceholder,
    help: s.asOfHelp,
    maxLength: 32,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
