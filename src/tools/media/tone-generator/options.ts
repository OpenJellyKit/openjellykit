import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(
    s.mode,
    { steady: s.steady, sweep: s.sweep, binaural: s.binaural },
    'steady',
  ),
  waveform: field.select(
    s.waveform,
    { sine: s.sine, square: s.square, sawtooth: s.sawtooth, triangle: s.triangle },
    'sine',
    { when: (v) => v.mode !== 'binaural' },
  ),
  frequency: field.number(s.frequency, 440, {
    min: 1,
    max: 48_000,
    step: 1,
    unit: s.hz,
    when: (v) => v.mode === 'steady',
  }),
  startFrequency: field.number(s.startFrequency, 20, {
    min: 1,
    max: 48_000,
    step: 1,
    unit: s.hz,
    when: (v) => v.mode === 'sweep',
  }),
  endFrequency: field.number(s.endFrequency, 20_000, {
    min: 1,
    max: 48_000,
    step: 1,
    unit: s.hz,
    when: (v) => v.mode === 'sweep',
  }),
  curve: field.segmented(s.curve, { log: s.logCurve, linear: s.linearCurve }, 'log', {
    help: s.curveHelp,
    when: (v) => v.mode === 'sweep',
  }),
  carrier: field.number(s.carrier, 200, {
    min: 40,
    max: 1500,
    step: 1,
    unit: s.hz,
    help: s.carrierHelp,
    when: (v) => v.mode === 'binaural',
  }),
  beat: field.number(s.beat, 10, {
    min: 0.5,
    max: 40,
    step: 0.5,
    unit: s.hz,
    when: (v) => v.mode === 'binaural',
  }),
  noise: field.select(
    s.noise,
    { none: s.noNoise, white: s.white, pink: s.pink, brown: s.brown },
    'none',
    { when: (v) => v.mode === 'binaural' },
  ),
  noiseLevel: field.slider(
    s.noiseLevel,
    -12,
    { min: -40, max: 0, step: 1, unit: s.db },
    { help: s.noiseLevelHelp, when: (v) => v.mode === 'binaural' && v.noise !== 'none' },
  ),
  output: field.segmented(
    s.output,
    { both: s.bothEars, left: s.leftOnly, right: s.rightOnly },
    'both',
    { when: (v) => v.mode !== 'binaural' },
  ),
  volume: field.slider(
    s.volume,
    -20,
    { min: -60, max: 0, step: 1, unit: s.dbfs },
    { help: s.volumeHelp },
  ),
  duration: field.number(s.duration, 5, { min: 0.1, max: 600, step: 0.1, unit: s.seconds }),
  sampleRate: field.select(
    s.sampleRate,
    { '44100': s.rate44, '48000': s.rate48, '96000': s.rate96 },
    '48000',
  ),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
