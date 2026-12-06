import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The longest number the fields take, in characters. */
export const MAX_FIELD_LENGTH = 25_000;

const ROUNDED = new Set(['divide', 'power', 'sqrt']);

export const fields = {
  a: field.text(s.a, '123456789012345678901234567890.0123456789', {
    mono: true,
    multiline: true,
    help: s.numberHelp,
    maxLength: MAX_FIELD_LENGTH,
  }),
  operation: field.select(
    s.operation,
    {
      add: s.add,
      subtract: s.subtract,
      multiply: s.multiply,
      divide: s.divide,
      divmod: s.divmod,
      power: s.power,
      sqrt: s.sqrt,
    },
    'multiply',
  ),
  b: field.text(s.b, '98765432109876543210.98765', {
    mono: true,
    multiline: true,
    maxLength: MAX_FIELD_LENGTH,
    when: (values) => values.operation !== 'sqrt',
  }),
  precision: field.number(s.precision, 50, {
    min: 1,
    max: 300,
    step: 1,
    help: s.precisionHelp,
    when: (values) => ROUNDED.has(String(values.operation)),
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
export type Operation = Inputs['operation'];
