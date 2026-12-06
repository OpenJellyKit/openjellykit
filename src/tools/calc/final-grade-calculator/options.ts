import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  current: field.number(s.current, 88, {
    min: 0,
    max: 200,
    unit: s.percentUnit,
    help: s.currentHelp,
  }),
  weight: field.number(s.weight, 25, {
    min: 0.1,
    max: 100,
    unit: s.percentUnit,
    help: s.weightHelp,
  }),
  target: field.number(s.target, 90, { min: 0, max: 200, unit: s.percentUnit }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
