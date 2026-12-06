import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  transition: field.segmented(
    s.transition,
    { none: s.none, gap: s.gap, crossfade: s.crossfade },
    'none',
  ),
  seconds: field.number(s.seconds, 1, {
    min: 0.05,
    max: 10,
    step: 0.05,
    unit: s.secondsUnit,
    help: s.secondsHelp,
    when: (values) => values.transition !== 'none',
  }),
  sampleRate: field.select(
    s.sampleRate,
    { highest: s.highest, '44100': s.rate44, '48000': s.rate48 },
    'highest',
  ),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
