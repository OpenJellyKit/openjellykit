import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  flatten: field.toggle(s.flatten, false, { help: s.flattenHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
