import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  skipEmpty: field.toggle(s.skipEmpty, true),
  skipHidden: field.toggle(s.skipHidden, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
