import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  speed: field.number(s.speed, 1.25, {
    min: 0.25,
    max: 4,
    step: 0.05,
    unit: s.times,
    help: s.speedHelp,
  }),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
