import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  prefix: field.text(s.prefix, '"', { placeholder: s.prefixPlaceholder, maxLength: 1000 }),
  suffix: field.text(s.suffix, '",', { placeholder: s.suffixPlaceholder, maxLength: 1000 }),
  skipBlank: field.toggle(s.skipBlank, true),
  trim: field.toggle(s.trim, false),
  escapes: field.toggle(s.escapes, true, { help: s.escapesHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
