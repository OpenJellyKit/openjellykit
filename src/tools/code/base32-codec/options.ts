import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  variant: field.segmented(s.variant, { standard: s.standard, hex: s.extendedHex }, 'standard', {
    help: s.variantHelp,
  }),
  padding: field.toggle(s.padding, true, { when: (values) => values.mode === 'encode' }),
  bytesAs: field.segmented(s.bytesAs, { text: s.text, hex: s.hex }, 'text', {
    help: s.bytesAsHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
