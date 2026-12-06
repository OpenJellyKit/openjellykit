import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  invested: field.number(s.invested, 10_000, { min: 0, step: 100, help: s.investedHelp }),
  returned: field.number(s.returned, 13_500, { min: 0, step: 100, help: s.returnedHelp }),
  period: field.number(s.period, 3, { min: 0, step: 1 }),
  unit: field.segmented(s.unit, { years: s.years, months: s.months, days: s.days }, 'years'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
