import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  start: field.text(s.startDate, '2026-03-14', {
    mono: true,
    placeholder: s.datePlaceholder,
    help: s.dateHelp,
    maxLength: 32,
  }),
  direction: field.segmented(s.direction, { add: s.add, subtract: s.subtract }, 'add'),
  amount: field.number(s.amount, 30, { min: 0, max: 3_652_059, step: 1 }),
  unit: field.select(
    s.unit,
    {
      days: s.days,
      weeks: s.weeks,
      months: s.months,
      years: s.years,
      'business-days': s.businessDays,
    },
    'days',
  ),
  weekend: field.select(
    s.weekend,
    { 'sat-sun': s.satSun, 'fri-sat': s.friSat, sun: s.sunOnly },
    'sat-sun',
    { when: (values) => values.unit === 'business-days' },
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
