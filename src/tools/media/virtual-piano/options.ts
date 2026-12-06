import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  timbre: field.select(
    s.timbre,
    { piano: s.piano, electric: s.electric, organ: s.organ, synth: s.synth },
    'piano',
  ),
  octave: field.select(
    s.octave,
    {
      '1': s.octaveName(1),
      '2': s.octaveName(2),
      '3': s.octaveName(3),
      '4': s.octaveName(4),
      '5': s.octaveName(5),
      '6': s.octaveName(6),
    },
    '3',
  ),
  volume: field.slider(s.volume, 70, { min: 0, max: 100, step: 1, unit: s.percent }),
  sustain: field.toggle(s.sustain, false, { help: s.sustainHelp }),
  labels: field.toggle(s.labels, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
