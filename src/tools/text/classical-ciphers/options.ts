import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Multipliers with an inverse modulo 26: the only ones an affine cipher can use. */
const MULTIPLIERS = {
  '1': '1',
  '3': '3',
  '5': '5',
  '7': '7',
  '9': '9',
  '11': '11',
  '15': '15',
  '17': '17',
  '19': '19',
  '21': '21',
  '23': '23',
  '25': '25',
};

const isCaesar = (v: Record<string, unknown>) => v.cipher === 'caesar';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  cipher: field.select(
    s.cipher,
    {
      caesar: s.caesar,
      vigenere: s.vigenere,
      atbash: s.atbash,
      affine: s.affine,
      railfence: s.railFence,
    },
    'caesar',
  ),
  direction: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode', {
    when: (v) => v.cipher !== 'atbash',
  }),
  shift: field.number(s.shift, 3, {
    min: 0,
    max: 25,
    step: 1,
    when: (v) => isCaesar(v) && !(v.direction === 'decode' && v.bruteForce),
  }),
  bruteForce: field.toggle(s.bruteForce, false, {
    help: s.bruteForceHelp,
    when: (v) => isCaesar(v) && v.direction === 'decode',
  }),
  key: field.text(s.key, 'LEMON', {
    mono: true,
    placeholder: s.keyPlaceholder,
    maxLength: 200,
    when: (v) => v.cipher === 'vigenere',
  }),
  a: field.select(s.multiplier, MULTIPLIERS, '5', {
    help: s.multiplierHelp,
    when: (v) => v.cipher === 'affine',
  }),
  b: field.number(s.offset, 8, { min: 0, max: 25, step: 1, when: (v) => v.cipher === 'affine' }),
  rails: field.number(s.rails, 3, {
    min: 2,
    max: 50,
    step: 1,
    when: (v) => v.cipher === 'railfence',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
