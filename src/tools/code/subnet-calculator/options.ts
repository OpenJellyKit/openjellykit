import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  address: field.text(s.address, '192.168.10.37/24', {
    placeholder: s.addressPlaceholder,
    help: s.addressHelp,
    mono: true,
    maxLength: 64,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
