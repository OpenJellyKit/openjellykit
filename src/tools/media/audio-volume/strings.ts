import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/audio-volume', {
  change: 'Change',
  db: 'dB',
  changeHelp: 'Positive is louder, negative is quieter. +6 dB is about twice the signal level.',
  fadeIn: 'Fade in',
  fadeOut: 'Fade out',
  seconds: 's',
  stopOnClip: 'Stop if the result would clip',
  stopOnClipHelp: 'Clipping flattens the loudest peaks and sounds harsh.',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Change volume',
  dropTitle: 'Drop audio files here',
  decoding: 'Decoding',
  working: 'Changing volume',
  nothingToDo: 'Choose a change other than 0 dB, or add a fade.',
  wouldClip: (change: string, peak: string) =>
    `Changing the volume by ${change} dB would clip: the loudest peak would reach ${peak} dBFS, above full scale.`,
  clipAdvice: (safe: string) =>
    `Use ${safe} dB or less, or turn off “Stop if the result would clip” to keep the clipped result.`,
});
