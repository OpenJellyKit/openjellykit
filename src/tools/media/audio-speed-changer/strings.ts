import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/audio-speed-changer', {
  speed: 'Speed',
  times: '×',
  speedHelp: 'From 0.25× to 4×. Pitch changes with speed, as on a tape or record.',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Change speed',
  dropTitle: 'Drop an audio file here',
  decoding: 'Decoding',
  working: 'Changing speed',
  sameSpeed: 'Choose a speed other than 1×.',
  sameSpeedDetail: 'At 1× the audio would come out exactly as it went in.',
});
