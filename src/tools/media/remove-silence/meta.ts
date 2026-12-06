import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-silence',
  category: 'media',
  title: 'Remove Silence From Audio',
  description:
    'Cut the silence from the start and end of audio files and shorten long pauses inside them, with your own threshold.',
  intro:
    'Tighten a podcast, voice memo or lecture recording by shortening the long pauses, or simply trim the dead air before the first word and after the last. Add one file or a whole batch and download the results as WAV.\n\nYou decide what counts as silence: the level below which sound is treated as quiet, how long a pause must last before it is touched, and how much of it to leave so that speech still breathes. Every cut gets a tiny fade on both sides, so the joins do not click.',
  keywords: [
    'trim silence',
    'cut pauses',
    'dead air',
    'shorten pauses',
    'podcast editing',
    'strip silence',
    'truncate silence',
    'voice memo',
    'quiet parts',
    'batch',
  ],
  related: [
    'media/audio-trimmer',
    'media/normalize-audio',
    'media/audio-tempo-changer',
    'media/audio-joiner',
    'media/audio-fade',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes each file into samples; an uncompressed WAV is read directly.',
    'The level is measured every 10 ms as an RMS value. A 10 ms window counts as silent when every channel is at or below the threshold you set.',
    'Silence at the very start and end is removed. With “Pauses and edges”, each pause at least as long as the minimum is shortened to the length you choose to keep, by taking out its middle.',
    'Each join gets a 3 ms fade out and fade in, and the result is written as WAV at the original sample rate in a background worker.',
  ],
  faq: [
    {
      q: 'What threshold should I use?',
      a: 'Start at -45 dB. A quiet room recorded with a decent microphone usually sits around -55 to -65 dB, so -45 dB catches its pauses without touching speech. If breaths or room noise are left in, raise it toward -35 dB; if quiet words are clipped, lower it.',
    },
    {
      q: 'Will it cut into words?',
      a: 'Only if the threshold is so high that soft sounds fall under it. Pauses are measured in 10 ms steps and some of each pause can be kept, so with sensible settings words are left whole.',
    },
    {
      q: 'What happens if nothing is silent?',
      a: 'You get a message for that file saying no silence matched, and no file is made, so you can raise the threshold or shorten the minimum pause and try again. A file that is entirely below the threshold is refused too.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each file can be up to 512 MB and about 23 minutes of 48 kHz stereo once decoded, because it is processed in memory. Files are processed one at a time. Nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    action: 'Remove silence',
    intent: 'edit',
    relevance: 30,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 50 },
});
