import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const when = (units: string) => ({
  when: (values: Record<string, FieldValue>) => values.units === units,
});

export const fields = {
  units: field.segmented(s.units, { metric: s.metric, imperial: s.imperial }, 'metric'),
  heightCm: field.number(s.height, 175, { min: 50, max: 250, unit: s.cm, ...when('metric') }),
  weightKg: field.number(s.weight, 70, { min: 2, max: 500, unit: s.kg, ...when('metric') }),
  heightFt: field.number(s.feet, 5, { min: 1, max: 8, step: 1, unit: s.ft, ...when('imperial') }),
  heightIn: field.number(s.inches, 9, { min: 0, max: 11.99, unit: s.in, ...when('imperial') }),
  weightLb: field.number(s.weight, 154, { min: 5, max: 1100, unit: s.lb, ...when('imperial') }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
