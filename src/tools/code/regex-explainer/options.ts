import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  pattern: field.text(s.patternLabel, '', { mono: true, placeholder: s.patternPlaceholder }),
  flags: field.text(s.flagsLabel, '', { mono: true, maxLength: 12 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
