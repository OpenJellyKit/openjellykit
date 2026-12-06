import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/audio-tempo-changer', {
  tempo: 'Tempo',
  times: '×',
  tempoHelp: 'From 0.5× (half speed) to 2× (double speed). The pitch stays the same.',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Change tempo',
  dropTitle: 'Drop an audio file here',
  decoding: 'Decoding',
  working: 'Stretching',
  sameTempo: 'Choose a tempo other than 1×.',
  sameTempoDetail: 'At 1× the audio would come out exactly as it went in.',
  badTempo: 'The tempo must be between 0.5× and 2×.',
});
