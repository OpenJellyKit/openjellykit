import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  data: field.text(s.data, '12, 15, 15, 18, 21, 24, 24, 24, 30, 95', {
    multiline: true,
    mono: true,
    maxLength: 2_000_000,
    placeholder: s.dataPlaceholder,
    help: s.dataHelp,
  }),
  method: field.select(
    s.method,
    { inclusive: s.inclusive, exclusive: s.exclusive, nearest: s.nearest },
    'inclusive',
  ),
} satisfies Fields;

export type StatisticsInputs = FieldValues<typeof fields>;
