import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  length: field.number(s.length, 960, {
    min: 0.01,
    max: 100000,
    step: 1,
    unit: s.px,
    help: s.lengthHelp,
  }),
  base: field.number(s.base, 16, { min: 0.01, max: 10000, step: 1, unit: s.px, help: s.baseHelp }),
  below: field.number(s.below, 2, { min: 0, max: 8, step: 1 }),
  above: field.number(s.above, 5, { min: 0, max: 12, step: 1 }),
  root: field.number(s.root, 16, { min: 1, max: 1000, step: 1, unit: s.px }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
