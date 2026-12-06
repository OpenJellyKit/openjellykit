import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'normalize-audio',
  category: 'media',
  title: 'Normalize Audio',
  description:
    'Find the loudest peak in an audio file and scale the whole file so that peak sits exactly at the level you choose.',
  intro:
    'Peak normalizing makes a recording as loud as it can be without clipping, or brings a set of clips to the same peak level. The tool finds the single loudest sample in any channel and raises or lowers everything by the same amount, so the balance and dynamics stay exactly as they were.\n\nThis is peak normalization, not loudness (LUFS) matching: two files with the same peak can still sound different in loudness. The result is a WAV file, made in your browser.',
  keywords: [
    'normalise',
    'peak normalize',
    'maximize volume',
    'loudest without clipping',
    'level audio',
    'dbfs',
    'headroom',
    'even out clips',
  ],
  related: ['media/audio-volume', 'media/audio-fade', 'media/audio-to-wav', 'media/audio-trimmer'],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file into samples; an uncompressed WAV is read directly.',
    'The tool scans every channel for the sample furthest from zero and works out the gain that moves it to your target.',
    'Every sample in every channel is multiplied by that one gain, and the result is written as WAV in a background worker.',
  ],
  faq: [
    {
      q: 'What level should I choose?',
      a: '-1 dBFS is a safe default: loud, with a little room so that a later MP3 or AAC encode does not clip. Use 0 dBFS only for a final WAV that will not be encoded again.',
    },
    {
      q: 'Will this make all my files sound equally loud?',
      a: 'Not necessarily. It matches peaks, and a file with one sharp peak can sound quieter than a dense one with the same peak. Matching perceived loudness needs a LUFS measurement, which this tool does not do.',
    },
    {
      q: 'Does it compress or limit the audio?',
      a: 'No. One gain is applied to the whole file, so quiet and loud parts keep the same relationship. Nothing is squashed.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Up to about 23 minutes of 48 kHz stereo, and files up to 512 MB, because the decoded audio is held in memory.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    action: 'Normalize loudness',
    intent: 'edit',
    relevance: 35,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
