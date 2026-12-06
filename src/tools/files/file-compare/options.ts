import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  hashes: field.toggle(s.hashes, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
