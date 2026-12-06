import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  bill: field.number(s.bill, 84.5, { min: 0, step: 1, help: s.billHelp }),
  tipPercent: field.number(s.tipPercent, 15, { min: 0, max: 100, step: 1, unit: '%' }),
  people: field.number(s.people, 1, { min: 1, max: 100, step: 1, unit: s.peopleUnit }),
  rounding: field.segmented(s.rounding, { exact: s.exact, up: s.roundUp }, 'exact', {
    help: s.roundingHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
