import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  number: field.text(s.number, s.sample, {
    mono: true,
    maxLength: 400,
    help: s.numberHelp,
  }),
  letters: field.segmented(
    s.letters,
    { keypad: s.keypadLetters, extended: s.extendedKeys },
    'keypad',
    { help: s.lettersHelp },
  ),
  toneMs: field.number(s.toneLength, 100, { min: 40, max: 2000, step: 10, unit: s.ms }),
  gapMs: field.number(s.gapLength, 100, { min: 40, max: 2000, step: 10, unit: s.ms }),
  pauseMs: field.number(s.pauseLength, 2000, { min: 0, max: 10_000, step: 100, unit: s.ms }),
  volume: field.slider(
    s.volume,
    -12,
    { min: -60, max: 0, step: 1, unit: s.dbfs },
    { help: s.volumeHelp },
  ),
  sampleRate: field.select(
    s.sampleRate,
    { '8000': s.rate8, '44100': s.rate44, '48000': s.rate48 },
    '48000',
  ),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
