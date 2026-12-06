import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** 10,000^10,000 has 40,001 digits: computed and printed in a few milliseconds. */
export const MAX = 10_000;
const help = s.rangeHelp(MAX.toLocaleString('en-US'));

export const fields = {
  n: field.number(s.n, 10, { min: 0, max: MAX, step: 1, help }),
  r: field.number(s.r, 3, { min: 0, max: MAX, step: 1 }),
  focus: field.select(
    s.focus,
    { nCr: s.nCr, nPr: s.nPr, nCrRep: s.nCrRep, nPrRep: s.nPrRep },
    'nCr',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
