import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  solveFor: field.segmented(s.solveFor, { cpc: s.cpc, spend: s.spend, clicks: s.clicks }, 'cpc'),
  spend: field.number(s.spendField, 1_200, {
    min: 0,
    step: 10,
    help: s.spendHelp,
    when: (values) => values.solveFor !== 'spend',
  }),
  clicks: field.number(s.clicks, 800, {
    min: 0,
    step: 1,
    when: (values) => values.solveFor !== 'clicks',
  }),
  cpc: field.number(s.cpcField, 1.5, {
    min: 0,
    step: 0.01,
    help: s.cpcHelp,
    when: (values) => values.solveFor !== 'cpc',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
