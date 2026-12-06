import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  start: field.text(s.start, '192.168.1.10', {
    placeholder: s.startPlaceholder,
    mono: true,
    maxLength: 32,
  }),
  end: field.text(s.end, '192.168.1.99', {
    placeholder: s.endPlaceholder,
    help: s.endHelp,
    mono: true,
    maxLength: 32,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
