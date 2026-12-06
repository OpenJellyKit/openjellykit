import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  address: field.text(s.address, '2001:db8:85a3::8a2e:370:7334/64', {
    placeholder: s.addressPlaceholder,
    help: s.addressHelp,
    mono: true,
    maxLength: 128,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
