import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_BARS, MAX_BPM, MIN_BPM, SIGNATURES } from './limits';
import { s } from './strings';

/** What shapes the live clicks. */
export const playFields = {
  bpm: field.number(s.bpm, 120, { min: MIN_BPM, max: MAX_BPM, step: 1, unit: s.bpmUnit }),
  signature: field.select(s.signature, SIGNATURES, '4-4'),
  accent: field.toggle(s.accent, true, { help: s.accentHelp }),
  volume: field.slider(s.volume, 80, { min: 0, max: 100, step: 1, unit: s.percent }),
} satisfies Fields;

/** What only the saved click track needs. */
export const fileFields = {
  bars: field.number(s.bars, 16, { min: 1, max: MAX_BARS, step: 1 }),
  sampleRate: field.select(s.sampleRate, { '44100': s.rate44, '48000': s.rate48 }, '48000'),
} satisfies Fields;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = { ...playFields, ...fileFields } satisfies Fields;

export type Options = FieldValues<typeof fields>;
