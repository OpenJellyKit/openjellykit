import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/stereo-mono-converter', {
  mode: 'Make',
  mono: 'Mono (mix all channels)',
  stereo: 'Stereo (mono copied to both sides)',
  swap: 'Stereo with left and right swapped',
  left: 'Mono from the left channel only',
  right: 'Mono from the right channel only',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Convert',
  dropTitle: 'Drop audio files here',
  decoding: 'Decoding',
  working: 'Remixing channels',
});
