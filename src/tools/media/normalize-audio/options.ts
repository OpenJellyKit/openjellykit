import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  target: field.number(s.target, -1, {
    min: -60,
    max: 0,
    step: 0.1,
    unit: s.dbfs,
    help: s.targetHelp,
  }),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
