import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  amount: field.number(s.loanAmount, 250_000, { min: 0, step: 1000 }),
  annualRate: field.number(s.interestRate, 5.5, {
    min: 0,
    max: 1000,
    step: 0.05,
    unit: s.aYear,
  }),
  years: field.number(s.term, 25, { min: 0, max: 100, step: 1, unit: s.years }),
  extraMonthly: field.number(s.extraMonthlyPayment, 0, {
    min: 0,
    step: 50,
    help: s.optionalPaidOnTop,
  }),
} satisfies Fields;
