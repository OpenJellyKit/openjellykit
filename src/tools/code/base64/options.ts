import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  urlSafe: field.toggle(s.urlSafe, false, {
    help: s.urlSafeHelp,
    when: (values) => values.mode === 'encode',
  }),
} satisfies Fields;

export type Base64Options = FieldValues<typeof fields>;
