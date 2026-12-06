import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  separator: field.select(
    s.separator,
    { space: s.space, comma: s.comma, newline: s.newline },
    'space',
    { when: (values) => values.mode === 'encode' },
  ),
  uppercase: field.toggle(s.uppercase, true, { when: (values) => values.mode === 'encode' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
