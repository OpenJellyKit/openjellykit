import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** 10,000! has 35,660 digits: computed and printed in well under a tenth of a second. */
export const MAX_N = 10_000;

export const fields = {
  n: field.number(s.n, 25, { min: 0, max: MAX_N, step: 1, help: s.nHelp }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
