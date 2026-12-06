import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  format: field.segmented(
    s.format,
    { hex: s.hex, binary: s.binary, octal: s.octal, decimal: s.decimal },
    'hex',
  ),
  units: field.segmented(s.units, { bytes: s.bytes, codepoints: s.codepoints }, 'bytes', {
    help: s.unitsHelp,
  }),
  separator: field.select(
    s.separator,
    { space: s.space, comma: s.comma, newline: s.newline, none: s.none },
    'space',
    { when: (values) => values.mode === 'encode' },
  ),
  prefix: field.toggle(s.prefix, false, {
    help: s.prefixHelp,
    when: (values) => values.mode === 'encode' && values.format !== 'decimal',
  }),
  uppercase: field.toggle(s.uppercase, false, {
    when: (values) => values.mode === 'encode' && values.format === 'hex',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
