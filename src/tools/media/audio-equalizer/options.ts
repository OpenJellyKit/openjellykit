import { field, type FieldValue, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const custom = (values: Record<string, FieldValue>) => values.preset === 'custom';
const GAIN = { min: -24, max: 24, step: 0.5, unit: s.db } as const;

export const fields = {
  preset: field.select(
    s.preset,
    {
      custom: s.custom,
      'bass-boost': s.bassBoost,
      'bass-cut': s.bassCut,
      'treble-boost': s.trebleBoost,
      'treble-cut': s.trebleCut,
      voice: s.voice,
      'de-mud': s.deMud,
      harsh: s.harsh,
      rumble: s.rumble,
      smile: s.smile,
      telephone: s.telephone,
    },
    'custom',
  ),
  lowCut: field.toggle(s.lowCut, false, { when: custom }),
  lowCutHz: field.number(s.lowCutHz, 80, {
    min: 20,
    max: 1000,
    step: 5,
    unit: s.hz,
    when: (v) => custom(v) && v.lowCut === true,
  }),
  lowGain: field.slider(s.lowGain, 0, GAIN, { when: custom }),
  lowFreq: field.number(s.lowFreq, 120, { min: 20, max: 2000, step: 5, unit: s.hz, when: custom }),
  mid1Gain: field.slider(s.mid1Gain, 0, GAIN, { when: custom }),
  mid1Freq: field.number(s.mid1Freq, 500, {
    min: 20,
    max: 20_000,
    step: 10,
    unit: s.hz,
    when: custom,
  }),
  mid1Q: field.number(s.mid1Q, 1, { min: 0.1, max: 24, step: 0.1, when: custom, help: s.qHelp }),
  mid2Gain: field.slider(s.mid2Gain, 0, GAIN, { when: custom }),
  mid2Freq: field.number(s.mid2Freq, 3000, {
    min: 20,
    max: 20_000,
    step: 10,
    unit: s.hz,
    when: custom,
  }),
  mid2Q: field.number(s.mid2Q, 1, { min: 0.1, max: 24, step: 0.1, when: custom }),
  highGain: field.slider(s.highGain, 0, GAIN, { when: custom }),
  highFreq: field.number(s.highFreq, 8000, {
    min: 1000,
    max: 20_000,
    step: 100,
    unit: s.hz,
    when: custom,
  }),
  highCut: field.toggle(s.highCut, false, { when: custom }),
  highCutHz: field.number(s.highCutHz, 12_000, {
    min: 1000,
    max: 20_000,
    step: 100,
    unit: s.hz,
    when: (v) => custom(v) && v.highCut === true,
  }),
  headroom: field.toggle(s.headroom, true, { help: s.headroomHelp }),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type PresetId = Options['preset'];
