import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  protect: field.toggle(s.requirePassword, false, { help: s.requirePasswordHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
