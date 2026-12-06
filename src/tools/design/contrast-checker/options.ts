import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  text: field.text(s.text, '#767676', {
    mono: true,
    placeholder: s.textPlaceholder,
    maxLength: 200,
  }),
  background: field.text(s.background, '#ffffff', {
    mono: true,
    placeholder: s.backgroundPlaceholder,
    maxLength: 200,
    help: s.anyCss,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
