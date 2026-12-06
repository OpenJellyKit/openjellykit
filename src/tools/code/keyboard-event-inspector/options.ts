import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  includeKeyup: field.toggle(s.includeKeyup, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
