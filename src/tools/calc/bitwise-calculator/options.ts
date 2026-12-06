import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const SHIFTS = new Set(['shl', 'sar', 'shr', 'rol', 'ror']);

export const fields = {
  operation: field.select(
    s.operation,
    {
      and: s.and,
      or: s.or,
      xor: s.xor,
      nand: s.nand,
      nor: s.nor,
      xnor: s.xnor,
      not: s.not,
      shl: s.shl,
      sar: s.sar,
      shr: s.shr,
      rol: s.rol,
      ror: s.ror,
    },
    'and',
  ),
  width: field.segmented(
    s.width,
    { '8': s.bits(8), '16': s.bits(16), '32': s.bits(32), '64': s.bits(64), '128': s.bits(128) },
    '8',
  ),
  a: field.text(s.a, '0b1100_1010', { mono: true, help: s.valueHelp, maxLength: 200 }),
  b: field.text(s.b, '0x0F', {
    mono: true,
    maxLength: 200,
    when: (values) => values.operation !== 'not' && !SHIFTS.has(String(values.operation)),
  }),
  places: field.text(s.places, '1', {
    mono: true,
    help: s.placesHelp,
    maxLength: 10,
    when: (values) => SHIFTS.has(String(values.operation)),
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
export type Operation = Inputs['operation'];
