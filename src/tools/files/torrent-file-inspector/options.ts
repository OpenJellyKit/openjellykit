import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  trackers: field.toggle(s.trackersOption, true, { help: s.trackersHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
