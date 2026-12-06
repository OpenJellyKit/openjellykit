import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/audio-joiner', {
  transition: 'Between files',
  none: 'Nothing',
  gap: 'Silence',
  crossfade: 'Crossfade',
  seconds: 'Length',
  secondsUnit: 's',
  secondsHelp: 'From 0.05 to 10 seconds.',
  sampleRate: 'Sample rate',
  highest: 'Highest of the files',
  rate44: '44.1 kHz',
  rate48: '48 kHz',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Join files',
  dropTitle: 'Drop audio files here',
  decodingFile: (index: number, count: number) => `Decoding file ${index} of ${count}`,
  working: 'Joining',
  badSeconds: 'The gap or crossfade must be between 0.05 and 10 seconds.',
});
