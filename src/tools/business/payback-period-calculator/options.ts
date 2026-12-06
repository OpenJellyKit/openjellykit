import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_PERIODS = 1200;

export const fields = {
  investment: field.number(s.investment, 100_000, { min: 0, step: 1000, help: s.investmentHelp }),
  pattern: field.segmented(s.pattern, { varied: s.varied, even: s.even }, 'varied'),
  flows: field.text(s.flows, s.sampleFlows, {
    multiline: true,
    mono: true,
    placeholder: s.flowsPlaceholder,
    maxLength: 40_000,
    help: s.flowsHelp,
    when: (values) => values.pattern === 'varied',
  }),
  perPeriod: field.number(s.perPeriod, 25_000, {
    step: 1000,
    when: (values) => values.pattern === 'even',
  }),
  periods: field.number(s.periods, 10, {
    min: 1,
    max: MAX_PERIODS,
    step: 1,
    when: (values) => values.pattern === 'even',
  }),
  period: field.select(
    s.period,
    { years: s.years, quarters: s.quarters, months: s.months },
    'years',
  ),
  discountRate: field.number(s.discountRate, 8, {
    min: 0,
    max: 100,
    step: 0.5,
    unit: '%',
    help: s.discountHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
