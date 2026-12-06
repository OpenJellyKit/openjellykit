import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/normalize-audio', {
  target: 'Peak level',
  dbfs: 'dBFS',
  targetHelp:
    '0 is full scale. -1 dBFS leaves a little headroom for later conversion to MP3 or AAC.',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  action: 'Normalize',
  dropTitle: 'Drop audio files here',
  decoding: 'Decoding',
  working: 'Normalizing',
  badTarget: 'The peak level must be between -60 and 0 dBFS.',
});
