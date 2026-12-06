import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  tempo: field.number(s.tempo, 0.8, {
    min: 0.5,
    max: 2,
    step: 0.01,
    unit: s.times,
    help: s.tempoHelp,
  }),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
