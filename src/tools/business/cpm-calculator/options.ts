import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  solveFor: field.segmented(
    s.solveFor,
    { cpm: s.cpm, spend: s.spend, impressions: s.impressions },
    'cpm',
  ),
  spend: field.number(s.spendField, 750, {
    min: 0,
    step: 10,
    help: s.spendHelp,
    when: (values) => values.solveFor !== 'spend',
  }),
  impressions: field.number(s.impressions, 300_000, {
    min: 0,
    step: 1000,
    help: s.impressionsHelp,
    when: (values) => values.solveFor !== 'impressions',
  }),
  cpm: field.number(s.cpmField, 2.5, {
    min: 0,
    step: 0.01,
    help: s.cpmHelp,
    when: (values) => values.solveFor !== 'cpm',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
