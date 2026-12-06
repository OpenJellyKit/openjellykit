import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_BARS, MAX_BPM, MAX_SWING, MIN_BPM, MIN_SWING } from './limits';
import { s } from './strings';

/** What shapes the beat, live and in the file. */
export const playFields = {
  kit: field.segmented(s.kit, { analog: s.analog, punchy: s.punchy, lofi: s.lofi }, 'analog'),
  bpm: field.number(s.bpm, 110, { min: MIN_BPM, max: MAX_BPM, step: 1, unit: s.bpmUnit }),
  swing: field.slider(
    s.swing,
    50,
    { min: MIN_SWING, max: MAX_SWING, step: 1, unit: s.percent },
    { help: s.swingHelp },
  ),
  volume: field.slider(s.volume, 80, { min: 0, max: 100, step: 1, unit: s.percent }),
} satisfies Fields;

/** What only the WAV file needs. */
export const fileFields = {
  bars: field.number(s.bars, 4, { min: 1, max: MAX_BARS, step: 1 }),
  loop: field.toggle(s.loop, true, { help: s.loopHelp }),
  sampleRate: field.select(s.sampleRate, { '44100': s.rate44, '48000': s.rate48 }, '48000'),
} satisfies Fields;

export const fields = { ...playFields, ...fileFields } satisfies Fields;

export type Options = FieldValues<typeof fields>;
