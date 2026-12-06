import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  includeCommon: field.toggle(s.includeCommon),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
