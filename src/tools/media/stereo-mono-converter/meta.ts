import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'stereo-mono-converter',
  category: 'media',
  title: 'Stereo to Mono Converter',
  description:
    'Mix stereo down to mono, turn mono into stereo, swap left and right, or keep just one channel of an audio file.',
  intro:
    'A podcast guest recorded on only one side, a phone speaker that plays only the left channel, a file that is twice the size it needs to be because both sides are identical: choose what you want and download the fixed file.\n\nMixing to mono averages the channels, so nothing is lost from either side and the level never jumps above the original. Keeping one channel discards the other completely. Everything runs in your browser and the result is a WAV file.',
  keywords: [
    'mono to stereo',
    'downmix',
    'convert to mono',
    'swap channels',
    'left channel',
    'right channel',
    'one sided audio',
    'split stereo',
    'channels',
  ],
  related: [
    'media/audio-to-wav',
    'media/audio-volume',
    'media/normalize-audio',
    'media/audio-trimmer',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file into samples; an uncompressed WAV is read directly.',
    'Mono is the average of all channels. Stereo copies a mono file to both sides; a file with more than two channels keeps its first two, which are front left and right in the usual layouts.',
    'Swapping exchanges the two sides, and left or right keeps that channel alone. The result is written as WAV in a background worker.',
  ],
  faq: [
    {
      q: 'Why is my mono mix quieter than I expected?',
      a: 'Averaging keeps the level safe: a sound that is only on one side ends up at half its level in the mix. Raise it afterwards with the volume or normalize tool if you need to.',
    },
    {
      q: 'Can stereo made from mono sound wider?',
      a: 'No. Both sides get exactly the same signal, so it sounds centered, just as the mono file did. This is useful for players and editors that insist on two channels.',
    },
    {
      q: 'What happens to a 5.1 file?',
      a: 'Mixing to mono averages all six channels. Converting to stereo keeps the first two channels, which drops the center, surround and bass channels, so mono is usually the better choice for surround audio.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Up to about 23 minutes of 48 kHz stereo, and files up to 512 MB, because the decoded audio is held in memory.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    action: 'Stereo or mono',
    intent: 'convert',
    relevance: 20,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
