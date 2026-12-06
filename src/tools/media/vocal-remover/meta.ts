import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'vocal-remover',
  category: 'media',
  title: 'Vocal Remover for Karaoke Tracks',
  description:
    'Turn a stereo song into a rough karaoke track by cancelling the centre-panned lead vocal, keeping the bass, and save it as WAV.',
  intro:
    'Most pop and rock mixes put the lead vocal dead centre, equally loud in both speakers, while guitars, keys and backing vocals spread out to the sides. Subtracting one channel from the other cancels whatever the two share, which takes out the voice and leaves much of the band.\n\nIt is the classic karaoke trick, not separation by machine learning, so the results depend on the mix: reverb on the voice often lingers, and anything else in the centre, such as a snare or a solo, fades with it. The bass and kick are put back by default. Everything happens in your browser.',
  keywords: [
    'karaoke maker',
    'remove voice from song',
    'instrumental',
    'backing track',
    'center channel removal',
    'phase cancellation',
    'acapella remover',
    'sing along',
  ],
  related: [
    'media/audio-equalizer',
    'media/stereo-mono-converter',
    'media/normalize-audio',
    'media/audio-pitch-shifter',
    'media/audio-trimmer',
    'media/audio-to-wav',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the song into samples; an uncompressed WAV is read directly.',
    'The side signal, half the difference between left and right, is everything that is not in the centre. It replaces the original, at the strength you choose.',
    'With bass kept, the centre below the cut-off (a steep 24 dB per octave low pass) is mixed back in, so the low end does not vanish with the voice.',
    'Optionally the result is raised so its peak sits at -1 dBFS, then written as WAV in a background worker.',
  ],
  faq: [
    {
      q: 'Why can I still hear the singer?',
      a: 'Only what is identical in both channels cancels. Stereo reverb and echo on the voice, doubled vocals panned apart and backing harmonies are different on each side, so they stay. Older recordings with the voice on one side do not work at all.',
    },
    {
      q: 'Does it work on a mono file?',
      a: 'No. With one channel, or two identical ones, there is no difference between the sides to keep, and the tool says so instead of saving silence.',
    },
    {
      q: 'Mono or wide stereo?',
      a: 'Wide stereo puts the side signal on the left and its inverse on the right, which sounds spacious on headphones but cancels to almost nothing on a single speaker. Mono puts the same signal on both sides and plays safely anywhere.',
    },
    {
      q: 'What happens to surround files?',
      a: 'Only the first two channels, front left and right in the usual layouts, are used, and the result is stereo.',
    },
    {
      q: 'How long a song can I use?',
      a: 'Up to about 23 minutes of 48 kHz stereo, and files up to 512 MB, because the decoded audio is held in memory while it is processed.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Remove vocals',
    intent: 'edit',
    relevance: 35,
    boostWhen: ['stereo'],
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
