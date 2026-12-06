import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  amount: field.number(s.amount, 25, { min: 0, step: 1 }),
  period: field.segmented(
    s.period,
    { hour: s.hour, day: s.day, week: s.week, month: s.month, year: s.year },
    'hour',
  ),
  hoursPerDay: field.number(s.hoursPerDay, 8, { min: 0.5, max: 24, step: 0.5, unit: s.hoursUnit }),
  daysPerWeek: field.number(s.daysPerWeek, 5, { min: 0.5, max: 7, step: 0.5, unit: s.daysUnit }),
  weeksPerYear: field.number(s.weeksPerYear, 52, {
    min: 1,
    max: 52,
    step: 1,
    unit: s.weeksUnit,
    help: s.weeksHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
