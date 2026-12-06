import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  alpha: field.toggle(s.invertAlpha, false, { help: s.invertAlphaHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
