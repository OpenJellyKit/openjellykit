import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  attendees: field.number(s.attendees, 6, { min: 1, max: 10_000, step: 1, unit: s.people }),
  basis: field.segmented(s.payBasis, { annual: s.annual, hourly: s.hourly }, 'annual'),
  salary: field.number(s.salary, 80_000, {
    min: 0,
    step: 1000,
    help: s.salaryHelp,
    when: (values) => values.basis === 'annual',
  }),
  hoursPerYear: field.number(s.hoursPerYear, 2080, {
    min: 1,
    max: 8760,
    step: 10,
    unit: s.hours,
    help: s.hoursHelp,
    when: (values) => values.basis === 'annual',
  }),
  hourlyRate: field.number(s.hourlyRate, 40, {
    min: 0,
    step: 1,
    help: s.salaryHelp,
    when: (values) => values.basis === 'hourly',
  }),
  overhead: field.number(s.overhead, 0, {
    min: 0,
    max: 500,
    step: 5,
    unit: s.percent,
    help: s.overheadHelp,
  }),
  minutes: field.number(s.duration, 60, { min: 1, max: 1440, step: 5, unit: s.minutes }),
  repeats: field.select(
    s.repeats,
    {
      once: s.once,
      daily: s.daily,
      weekly: s.weekly,
      fortnightly: s.fortnightly,
      monthly: s.monthly,
    },
    'once',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
