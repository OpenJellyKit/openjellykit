import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  input: field.text(s.input, '2026', { help: s.inputHelp, mono: true, maxLength: 40 }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
