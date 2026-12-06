import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  alt: field.text(s.alt, '', { placeholder: s.altPlaceholder, maxLength: 300, help: s.altHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
