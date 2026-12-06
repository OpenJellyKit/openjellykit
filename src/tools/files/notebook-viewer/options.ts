import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  code: field.toggle(s.showCode, true),
  outputs: field.toggle(s.showOutputs, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
