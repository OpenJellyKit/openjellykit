import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  date: field.text(s.date, '1969-07-20', {
    mono: true,
    placeholder: '2026-03-14',
    help: s.dateHelp,
    maxLength: 32,
  }),
  weekStart: field.segmented(
    s.weekStart,
    { monday: s.monday, sunday: s.sunday, saturday: s.saturday },
    'monday',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
