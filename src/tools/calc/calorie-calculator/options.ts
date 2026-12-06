import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const when = (units: string) => ({
  when: (values: Record<string, FieldValue>) => values.units === units,
});

export const ACTIVITY_LABELS = {
  sedentary: s.sedentary,
  light: s.light,
  moderate: s.moderate,
  active: s.active,
  extra: s.extra,
} as const;

export const GOAL_LABELS = {
  maintain: s.maintain,
  'lose-0.25': s.lose025,
  'lose-0.5': s.lose05,
  'lose-0.75': s.lose075,
  'gain-0.25': s.gain025,
  'gain-0.5': s.gain05,
} as const;

export const fields = {
  units: field.segmented(s.units, { metric: s.metric, imperial: s.imperial }, 'metric'),
  sex: field.segmented(s.sex, { male: s.male, female: s.female }, 'female', { help: s.sexHelp }),
  age: field.number(s.age, 35, { min: 18, max: 100, step: 1, unit: s.years }),
  heightCm: field.number(s.height, 168, { min: 100, max: 250, unit: s.cm, ...when('metric') }),
  weightKg: field.number(s.weight, 68, { min: 25, max: 400, unit: s.kg, ...when('metric') }),
  heightFt: field.number(s.feet, 5, { min: 3, max: 8, step: 1, unit: s.ft, ...when('imperial') }),
  heightIn: field.number(s.inches, 6, { min: 0, max: 11.99, unit: s.in, ...when('imperial') }),
  weightLb: field.number(s.weight, 150, { min: 55, max: 880, unit: s.lb, ...when('imperial') }),
  activity: field.select(s.activity, ACTIVITY_LABELS, 'light'),
  goal: field.select(s.goal, GOAL_LABELS, 'maintain'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
