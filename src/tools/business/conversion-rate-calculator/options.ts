import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  solveFor: field.segmented(
    s.solveFor,
    { rate: s.rate, conversions: s.conversions, visitors: s.visitors },
    'rate',
  ),
  conversions: field.number(s.conversions, 36, {
    min: 0,
    step: 1,
    help: s.conversionsHelp,
    when: (values) => values.solveFor !== 'conversions',
  }),
  visitors: field.number(s.visitors, 1_200, {
    min: 0,
    step: 10,
    help: s.visitorsHelp,
    when: (values) => values.solveFor !== 'visitors',
  }),
  rate: field.number(s.rateField, 3, {
    min: 0,
    step: 0.1,
    unit: s.percentUnit,
    when: (values) => values.solveFor !== 'rate',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
