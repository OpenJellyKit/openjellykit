import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  startValue: field.number(s.startValue, 10_000, { min: 0, step: 100 }),
  endValue: field.number(s.endValue, 19_500, { min: 0, step: 100 }),
  period: field.number(s.period, 5, { min: 0, step: 1 }),
  periodUnit: field.segmented(s.periodUnit, { years: s.years, months: s.months }, 'years'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
