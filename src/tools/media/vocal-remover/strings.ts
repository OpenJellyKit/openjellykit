import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/vocal-remover', {
  strength: 'Strength',
  strengthHelp: 'How much of the centre to take out. Lower values keep some of the voice.',
  keepBass: 'Keep the bass and kick drum',
  keepBassHelp: 'They are usually in the centre too; this puts back everything below the cut-off.',
  bassHz: 'Keep below',
  output: 'Result',
  mono: 'Mono',
  wide: 'Wide stereo',
  outputHelp:
    'Wide stereo keeps the two sides apart, but they cancel each other when played on one speaker.',
  louder: 'Raise the level afterwards',
  louderHelp: 'Removing the centre makes a track quieter; this brings the peak back to -1 dBFS.',
  hz: 'Hz',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Remove vocals',
  dropTitle: 'Drop a stereo song here',
  decoding: 'Decoding',
  working: 'Removing the centre',
  oneChannel:
    'This file has only one channel. Removing vocals needs a stereo recording, where the voice sits in the middle between the two sides.',
  identical:
    'The left and right channels are identical, so there is no centre to separate: removing it would leave silence.',
  nothingLeft:
    'Almost nothing is left after removing the centre. This recording has little or no stereo difference to work with.',
});
