import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  homePrice: field.number(s.homePrice, 400_000, { min: 0, step: 5000 }),
  downPaymentUnit: field.segmented(
    s.downPaymentUnit,
    { percent: s.percent, amount: s.amount },
    'percent',
  ),
  downPaymentPercent: field.number(s.downPaymentPercent, 20, {
    min: 0,
    max: 100,
    step: 1,
    unit: s.percentUnit,
    when: (values) => values.downPaymentUnit === 'percent',
  }),
  downPaymentAmount: field.number(s.downPaymentAmount, 80_000, {
    min: 0,
    step: 1000,
    when: (values) => values.downPaymentUnit === 'amount',
  }),
  annualRate: field.number(s.annualRate, 6.5, { min: 0, max: 100, step: 0.125, unit: s.aYear }),
  years: field.number(s.years, 30, { min: 1, max: 50, step: 1, unit: s.yearsUnit }),
  propertyTax: field.number(s.propertyTax, 4800, { min: 0, step: 100, unit: s.perYear }),
  insurance: field.number(s.insurance, 1500, { min: 0, step: 100, unit: s.perYear }),
  pmiRate: field.number(s.pmiRate, 0.5, {
    min: 0,
    max: 10,
    step: 0.05,
    unit: s.pmiUnit,
    help: s.pmiHelp,
  }),
  hoa: field.number(s.hoa, 0, { min: 0, step: 10, unit: s.perMonth }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
