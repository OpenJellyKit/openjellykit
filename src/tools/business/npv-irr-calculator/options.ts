import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  initial: field.number(s.initial, 10_000, { min: 0, step: 100, help: s.initialHelp }),
  rate: field.number(s.rate, 10, {
    min: -99,
    max: 1000,
    step: 0.25,
    unit: s.ratePerPeriod,
    help: s.rateHelp,
  }),
  period: field.segmented(s.period, { year: s.year, quarter: s.quarter, month: s.month }, 'year'),
  flows: field.text(s.flows, s.sampleFlows, {
    multiline: true,
    mono: true,
    maxLength: 20_000,
    help: s.flowsHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
