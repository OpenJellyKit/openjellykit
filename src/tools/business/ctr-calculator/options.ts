import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  solveFor: field.segmented(
    s.solveFor,
    { ctr: s.ctr, clicks: s.clicks, impressions: s.impressions },
    'ctr',
  ),
  clicks: field.number(s.clicks, 250, {
    min: 0,
    step: 1,
    when: (values) => values.solveFor !== 'clicks',
  }),
  impressions: field.number(s.impressions, 10_000, {
    min: 0,
    step: 100,
    help: s.impressionsHelp,
    when: (values) => values.solveFor !== 'impressions',
  }),
  ctr: field.number(s.ctrField, 2.5, {
    min: 0,
    step: 0.1,
    unit: s.percentUnit,
    help: s.ctrHelp,
    when: (values) => values.solveFor !== 'ctr',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
