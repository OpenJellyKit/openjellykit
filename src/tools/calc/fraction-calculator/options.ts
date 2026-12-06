import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Longest entry in each box. Exact BigInt arithmetic stays instant well past this. */
export const MAX_LENGTH = 200;

export const fields = {
  first: field.text(s.first, '1 1/2', { mono: true, maxLength: MAX_LENGTH, help: s.fractionHelp }),
  operation: field.segmented(
    s.operation,
    { add: s.add, subtract: s.subtract, multiply: s.multiply, divide: s.divide },
    'add',
  ),
  second: field.text(s.second, '3/4', { mono: true, maxLength: MAX_LENGTH }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
