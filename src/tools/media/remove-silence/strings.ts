import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/remove-silence', {
  scope: 'Remove',
  scopeAll: 'Pauses and edges',
  scopeEdges: 'Start and end only',
  threshold: 'Silence below',
  thresholdHelp: 'Sound at or below this level counts as silence. -45 dB suits most speech.',
  db: 'dB',
  minSilence: 'Shorten pauses longer than',
  minSilenceHelp: 'Pauses shorter than this are left alone.',
  keep: 'Leave of each pause',
  keepHelp: 'How much of a long pause to keep, so speech still has room to breathe. 0 removes it.',
  seconds: 's',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Remove silence',
  dropTitle: 'Drop audio files here',
  decoding: 'Decoding',
  working: 'Removing silence',
  badThreshold: 'The threshold must be between -90 and -10 dB.',
  badMinSilence: 'The minimum pause must be between 0.05 and 60 seconds.',
  badKeep: 'The pause left in place must be between 0 and 10 seconds.',
  keepTooLong: 'The pause left in place must be shorter than the minimum pause.',
  keepTooLongDetail:
    'Otherwise every pause that is long enough to be shortened would already be short enough.',
});
