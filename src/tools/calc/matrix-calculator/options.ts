import { field, type FieldValue, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Ten rows of ten 15-digit fractions fit with room to spare. */
export const MAX_LENGTH = 4000;
export const MAX_POWER = 20;

const usesB = (v: Record<string, FieldValue>) =>
  v.operation === 'add' || v.operation === 'subtract' || v.operation === 'multiply';

export const fields = {
  operation: field.select(
    s.operation,
    {
      add: s.opAdd,
      subtract: s.opSubtract,
      multiply: s.opMultiply,
      transpose: s.opTranspose,
      inverse: s.opInverse,
      determinant: s.opDeterminant,
      rank: s.opRank,
      eigen: s.opEigen,
      power: s.opPower,
    },
    'multiply',
  ),
  a: field.text(s.matrixA, '2 -1 0\n-1 2 -1\n0 -1 2', {
    multiline: true,
    mono: true,
    maxLength: MAX_LENGTH,
    placeholder: s.matrixPlaceholder,
    help: s.matrixHelp,
  }),
  b: field.text(s.matrixB, '1 0 2\n0 1 0\n3 0 1', {
    multiline: true,
    mono: true,
    maxLength: MAX_LENGTH,
    placeholder: s.matrixPlaceholder,
    when: usesB,
  }),
  exponent: field.number(s.exponent, 2, {
    min: 0,
    max: MAX_POWER,
    step: 1,
    help: s.exponentHelp,
    when: (v) => v.operation === 'power',
  }),
  style: field.segmented(s.style, { fraction: s.fractions, decimal: s.decimals }, 'fraction'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
