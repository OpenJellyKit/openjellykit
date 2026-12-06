import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  fadeIn: field.number(s.fadeIn, 2, { min: 0, max: 600, step: 0.1, unit: s.seconds }),
  fadeOut: field.number(s.fadeOut, 3, { min: 0, max: 600, step: 0.1, unit: s.seconds }),
  curve: field.select(
    s.curve,
    { 'equal-power': s.equalPower, 's-curve': s.sCurve, linear: s.linear },
    'equal-power',
  ),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
