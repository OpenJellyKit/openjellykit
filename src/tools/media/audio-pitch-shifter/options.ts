import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  semitones: field.number(s.semitones, 2, {
    min: -12,
    max: 12,
    step: 1,
    help: s.semitonesHelp,
  }),
  cents: field.number(s.cents, 0, { min: -100, max: 100, step: 1, help: s.centsHelp }),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
