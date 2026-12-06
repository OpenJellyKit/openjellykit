import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  goal: field.number(s.goal, 20_000, { min: 0, step: 500 }),
  current: field.number(s.current, 2000, { min: 0, step: 100 }),
  annualRate: field.number(s.annualRate, 4, {
    min: 0,
    max: 100,
    step: 0.1,
    unit: s.aYear,
    help: s.rateHelp,
  }),
  solveFor: field.segmented(s.solveFor, { deposit: s.solveDeposit, time: s.solveTime }, 'deposit'),
  years: field.number(s.years, 5, {
    min: 0,
    max: 100,
    step: 1,
    unit: s.yearsUnit,
    when: (values) => values.solveFor === 'deposit',
  }),
  monthlyDeposit: field.number(s.monthlyDeposit, 300, {
    min: 0,
    step: 10,
    help: s.depositHelp,
    when: (values) => values.solveFor === 'time',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
