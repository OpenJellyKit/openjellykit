import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/audio-fade', {
  fadeIn: 'Fade in',
  fadeOut: 'Fade out',
  seconds: 's',
  fadeHelp: 'Seconds. 0 leaves that end as it is.',
  curve: 'Curve',
  equalPower: 'Smooth (equal power)',
  sCurve: 'Gentle start and finish (S-curve)',
  linear: 'Straight line (linear)',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Apply fades',
  dropTitle: 'Drop audio files here',
  decoding: 'Decoding',
  working: 'Applying fades',
  noFade: 'Set a fade-in, a fade-out or both.',
  noFadeDetail: 'Both are 0 seconds, so there is nothing to change.',
});
