import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  principal: field.number(s.principal, 5000, { min: 0, step: 100 }),
  annualRate: field.number(s.annualRate, 6, { min: 0, max: 1000, step: 0.1, unit: s.aYear }),
  term: field.number(s.term, 18, { min: 0, step: 1 }),
  termUnit: field.segmented(
    s.termUnit,
    { days: s.days, months: s.months, years: s.years },
    'months',
  ),
  dayBasis: field.segmented(s.dayBasis, { '365': s.basis365, '360': s.basis360 }, '365', {
    help: s.dayBasisHelp,
    when: (values) => values.termUnit === 'days',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
