import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  principal: field.number(s.principal, 10_000, { min: 0, step: 100 }),
  contribution: field.number(s.contribution, 200, {
    min: 0,
    step: 10,
    help: s.contributionHelp,
  }),
  contributionFrequency: field.segmented(
    s.contributionFrequency,
    { monthly: s.month, yearly: s.year },
    'monthly',
  ),
  annualRate: field.number(s.annualRate, 6, { min: 0, max: 100, step: 0.1, unit: s.aYear }),
  compounding: field.select(
    s.compounding,
    {
      annually: s.annually,
      semiannually: s.semiannually,
      quarterly: s.quarterly,
      monthly: s.monthly,
      daily: s.daily,
    },
    'monthly',
  ),
  years: field.number(s.years, 10, {
    min: 0,
    max: 100,
    step: 1,
    unit: s.yearsUnit,
    help: s.yearsHelp,
  }),
  timing: field.segmented(s.timing, { end: s.end, start: s.start }, 'end'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
