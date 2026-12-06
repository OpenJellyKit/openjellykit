import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  amount: field.slider(s.amount, 100, { min: 0, max: 500, step: 5, unit: '%' }),
  radius: field.slider(s.radius, 2, { min: 1, max: 20, step: 0.5, unit: s.px }),
  threshold: field.slider(s.threshold, 0, { min: 0, max: 64, step: 1 }, { help: s.thresholdHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
