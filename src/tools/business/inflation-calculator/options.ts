import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  amount: field.number(s.amount, 1000, { min: 0, step: 100 }),
  rate: field.number(s.rate, 3, {
    min: -99,
    max: 1000,
    step: 0.1,
    unit: s.aYear,
    help: s.rateHelp,
  }),
  years: field.number(s.years, 10, { min: 0, max: 100, step: 1, unit: s.yearsUnit }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
