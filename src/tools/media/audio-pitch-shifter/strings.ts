import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/audio-pitch-shifter', {
  semitones: 'Semitones',
  semitonesHelp: 'From -12 to +12. 12 semitones is one octave.',
  cents: 'Cents',
  centsHelp: 'Fine tuning, from -100 to +100. 100 cents make a semitone.',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Change pitch',
  dropTitle: 'Drop an audio file here',
  decoding: 'Decoding',
  working: 'Shifting pitch',
  noShift: 'Choose a shift other than zero.',
  noShiftDetail: 'With no semitones and no cents the audio would come out exactly as it went in.',
  badSemitones: 'Semitones must be a whole number from -12 to +12.',
  badCents: 'Cents must be a whole number from -100 to +100.',
});
