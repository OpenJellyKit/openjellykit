import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  annualRate: field.number(s.annualRate, 8, { min: 0, max: 1000, step: 0.5, unit: s.aYear }),
  compounding: field.segmented(
    s.compounding,
    { annually: s.annually, monthly: s.monthly, daily: s.daily, continuous: s.continuous },
    'annually',
    { help: s.compoundingHelp },
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
