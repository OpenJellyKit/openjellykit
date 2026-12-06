import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  revenue: field.number(s.revenue, 8_400, { min: 0, step: 100, help: s.revenueHelp }),
  spend: field.number(s.spend, 2_000, { min: 0, step: 50, help: s.spendHelp }),
  margin: field.number(s.margin, 40, {
    min: 0,
    max: 100,
    step: 1,
    unit: s.percentUnit,
    help: s.marginHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
