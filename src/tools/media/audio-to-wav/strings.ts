import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/audio-to-wav', {
  bitDepth: 'Bit depth',
  bits16: '16-bit (CD quality)',
  bits24: '24-bit',
  bits32f: '32-bit float',
  sampleRate: 'Sample rate',
  sampleRateHelp: 'Keep the original unless a program or device needs a particular rate.',
  original: 'Keep the original',
  rate: (hz: string) => `${hz} Hz`,
  channels: 'Channels',
  keepChannels: 'Keep as they are',
  mono: 'Mono',
  stereo: 'Stereo',
  action: 'Convert to WAV',
  dropTitle: 'Drop audio or video files here',
  decoding: 'Decoding',
  writing: 'Writing WAV',
});
