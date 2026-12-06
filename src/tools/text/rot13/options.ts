import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  cipher: field.segmented(s.cipher, { rot13: s.rot13, caesar: s.caesar, rot47: s.rot47 }, 'rot13'),
  shift: field.number(s.shift, 3, {
    min: 1,
    max: 25,
    step: 1,
    when: (v) => v.cipher === 'caesar',
  }),
  direction: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode', {
    when: (v) => v.cipher === 'caesar',
  }),
  rotateDigits: field.toggle(s.rotateDigits, false, {
    help: s.rotateDigitsHelp,
    when: (v) => v.cipher === 'rot13',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
