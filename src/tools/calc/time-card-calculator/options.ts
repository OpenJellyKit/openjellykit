import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  shifts: field.text(s.shifts, s.sampleShifts, {
    multiline: true,
    mono: true,
    placeholder: s.shiftsPlaceholder,
    help: s.shiftsHelp,
    maxLength: 10_000,
  }),
  rounding: field.select(
    s.rounding,
    { none: s.roundNone, '5': s.round5, '6': s.round6, '15': s.round15 },
    'none',
  ),
  overtime: field.segmented(
    s.overtime,
    { none: s.overtimeNone, weekly: s.overtimeWeekly, daily: s.overtimeDaily },
    'weekly',
  ),
  weeklyThreshold: field.number(s.weeklyThreshold, 40, {
    min: 0,
    max: 168,
    unit: s.hoursUnit,
    when: (values) => values.overtime === 'weekly',
  }),
  dailyThreshold: field.number(s.dailyThreshold, 8, {
    min: 0,
    max: 24,
    unit: s.hoursUnit,
    when: (values) => values.overtime === 'daily',
  }),
  rate: field.number(s.rate, 0, { min: 0, max: 1_000_000, help: s.rateHelp }),
  multiplier: field.number(s.multiplier, 1.5, {
    min: 1,
    max: 10,
    step: 0.25,
    unit: s.multiplierUnit,
    when: (values) => values.overtime !== 'none',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
