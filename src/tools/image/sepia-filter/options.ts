import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  amount: field.slider(s.intensity, 100, { min: 0, max: 100, step: 1, unit: '%' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
