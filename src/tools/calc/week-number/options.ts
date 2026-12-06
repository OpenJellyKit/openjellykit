import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  date: field.text(s.dateOrWeek, '2026-03-14', {
    mono: true,
    placeholder: s.placeholder,
    help: s.help,
    maxLength: 32,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
