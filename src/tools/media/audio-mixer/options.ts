import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Settings for the whole mix. Each track's own settings live with the track, in Tool.tsx. */
export const fields = {
  autoLower: field.toggle(s.autoLower, true, { help: s.autoLowerHelp }),
  curve: field.select(
    s.curve,
    { 'equal-power': s.equalPower, 's-curve': s.sCurve, linear: s.linear },
    'equal-power',
  ),
  sampleRate: field.select(
    s.sampleRate,
    { highest: s.highest, '44100': s.rate44, '48000': s.rate48 },
    'highest',
  ),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
