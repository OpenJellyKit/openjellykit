import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-volume',
  category: 'media',
  title: 'Audio Volume Changer',
  description:
    'Make an audio file louder or quieter by an exact number of decibels, with a warning before anything clips.',
  intro:
    'A voice memo that is too quiet to hear on a phone, a backing track that drowns out the singer, a clip that needs to match the others: enter how many decibels to add or take away and save the result.\n\nBy default the tool stops and tells you if the boost would push peaks past full scale, and how far you can go instead. You can add a fade-in or fade-out in the same step. The result is a WAV file, made in your browser.',
  keywords: [
    'volume booster',
    'make audio louder',
    'make audio quieter',
    'increase volume',
    'decrease volume',
    'gain',
    'amplify',
    'decibel',
    'boost mp3',
  ],
  related: [
    'media/normalize-audio',
    'media/audio-fade',
    'media/audio-trimmer',
    'media/audio-to-wav',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file into samples; an uncompressed WAV is read directly.',
    'Every sample is multiplied by the gain the decibel figure stands for: +6 dB roughly doubles the signal, -6 dB halves it.',
    'Any fades are applied after the change, then the tool checks for samples beyond full scale before writing the WAV.',
  ],
  faq: [
    {
      q: 'What does clipping mean?',
      a: 'A digital file cannot hold a sample louder than full scale. Raising a file past that flattens the tops of the loudest waves, which sounds harsh and distorted. The tool warns before it happens and tells you the largest safe change.',
    },
    {
      q: 'Can I keep the clipped result anyway?',
      a: 'Yes: turn off “Stop if the result would clip”. A 16 or 24-bit file then has its peaks cut flat. A 32-bit float file keeps the values above full scale, but they will still clip when played or converted.',
    },
    {
      q: 'How is this different from normalizing?',
      a: 'Here you choose the change in decibels. Normalizing works the change out for you, so that the loudest peak lands on a level you choose.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Up to about 23 minutes of 48 kHz stereo, and files up to 512 MB, because the decoded audio is held in memory.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    action: 'Change volume',
    intent: 'edit',
    relevance: 40,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
