import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  price: field.number(s.price, 49, { min: 0, step: 1 }),
  units: field.number(s.units, 200, { min: 0, step: 10, help: s.unitsHelp }),
  growth: field.number(s.growth, 5, {
    min: -99,
    max: 1000,
    step: 0.5,
    unit: s.growthUnit,
    help: s.growthHelp,
  }),
  months: field.number(s.months, 12, { min: 1, max: 120, step: 1, unit: s.monthsUnit }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
