import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;
const metric = (values: Values) => values.units === 'metric';
const imperial = (values: Values) => values.units === 'imperial';

export const fields = {
  sex: field.segmented(s.sex, { male: s.male, female: s.female }, 'male'),
  units: field.segmented(s.units, { metric: s.metric, imperial: s.imperial }, 'metric'),
  heightCm: field.number(s.height, 175, { min: 120, max: 230, unit: s.cm, when: metric }),
  heightFt: field.number(s.feet, 5, { min: 3, max: 7, step: 1, unit: s.ft, when: imperial }),
  heightIn: field.number(s.inches, 9, { min: 0, max: 11.99, unit: s.in, when: imperial }),
  neckCm: field.number(s.neck, 37, {
    min: 20,
    max: 70,
    unit: s.cm,
    help: s.neckHelp,
    when: metric,
  }),
  neckIn: field.number(s.neck, 14.5, {
    min: 8,
    max: 27.5,
    unit: s.in,
    help: s.neckHelp,
    when: imperial,
  }),
  waistCm: field.number(s.waist, 85, {
    min: 40,
    max: 200,
    unit: s.cm,
    help: s.waistHelp,
    when: metric,
  }),
  waistIn: field.number(s.waist, 33.5, {
    min: 16,
    max: 79,
    unit: s.in,
    help: s.waistHelp,
    when: imperial,
  }),
  hipCm: field.number(s.hip, 98, {
    min: 50,
    max: 200,
    unit: s.cm,
    help: s.hipHelp,
    when: (values) => metric(values) && values.sex === 'female',
  }),
  hipIn: field.number(s.hip, 38.5, {
    min: 20,
    max: 79,
    unit: s.in,
    help: s.hipHelp,
    when: (values) => imperial(values) && values.sex === 'female',
  }),
  weightKg: field.number(s.weight, 75, {
    min: 0,
    max: 300,
    unit: s.kg,
    help: s.weightHelp,
    when: metric,
  }),
  weightLb: field.number(s.weight, 165, {
    min: 0,
    max: 660,
    unit: s.lb,
    help: s.weightHelp,
    when: imperial,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
