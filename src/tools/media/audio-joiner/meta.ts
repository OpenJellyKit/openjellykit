import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-joiner',
  category: 'media',
  title: 'Audio Joiner',
  description:
    'Join several audio files into one WAV in the order you choose, back to back, with a gap of silence or with crossfades.',
  intro:
    'Put the chapters of an audiobook back together, stitch interview takes into one file, or build a short mix with smooth crossfades. Add the files, move them into order with the up and down buttons, and download one WAV.\n\nFiles can differ in format, sample rate and channel count: MP3 next to WAV next to M4A is fine. Everything is brought to one sample rate (the highest among the files unless you pick one), and a mono file placed beside stereo ones plays in both ears.',
  keywords: [
    'merge audio',
    'combine mp3',
    'concatenate audio',
    'join mp3',
    'crossfade',
    'audiobook chapters',
    'stitch recordings',
    'append audio',
    'mp3 joiner',
  ],
  related: [
    'media/audio-trimmer',
    'media/audio-fade',
    'media/remove-silence',
    'media/normalize-audio',
    'media/audio-to-wav',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each file is decoded by the browser in turn (an uncompressed WAV is read directly), and the set is refused if the decoded audio together would not fit in memory.',
    'In a background worker, files at a different sample rate are resampled with a band-limited filter, and files with fewer channels have their last channel repeated.',
    'The clips are laid end to end in the order of the list: touching, with the silence you set between them, or overlapping by the crossfade length on an equal-power curve.',
    'The result is written as one WAV file.',
  ],
  faq: [
    {
      q: 'Is the join seamless?',
      a: 'With no gap and no crossfade, the last sample of one file is followed directly by the first sample of the next, so nothing is added or lost. Compressed formats such as MP3 can carry a few milliseconds of encoder padding at their edges, which stays in.',
    },
    {
      q: 'How long can a crossfade be?',
      a: 'Up to 10 seconds, but never more than half of either file it joins, so a short clip is never swallowed by its neighbours. The crossfade makes the result shorter by its length at every join.',
    },
    {
      q: 'Why is the result a WAV file?',
      a: 'WAV is uncompressed, so joining never re-encodes the audio a second time and every player and editor opens it. Use a converter afterwards if you need a smaller file.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The files together can be up to 1 GB and about 23 minutes of 48 kHz stereo once decoded, because the joined audio is held in memory. Nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    minFiles: 2,
    action: 'Join',
    intent: 'organize',
    relevance: 60,
    prefersMany: true,
  },
  produces: { kinds: ['audio/wav'] },
  limits: {
    maxInputBytes: 512 * 1024 * 1024,
    maxTotalBytes: 1024 * 1024 * 1024,
    maxFiles: 100,
    warnBytes: 100 * 1024 * 1024,
  },
});
