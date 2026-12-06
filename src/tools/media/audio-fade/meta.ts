import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-fade',
  category: 'media',
  title: 'Audio Fade In and Out',
  description:
    'Add a fade-in at the start and a fade-out at the end of an audio clip, with the lengths and curve you choose.',
  intro:
    'A song cut out of a longer recording, a podcast intro or a ringtone usually starts and stops abruptly, often with a click. A short fade at each end makes it start from silence and finish in silence.\n\nSet each fade in seconds, or leave one at 0 to keep that end as it is, and pick the curve. The result is saved as WAV, so the faded file loses nothing more than the original already had. Everything happens in your browser.',
  keywords: [
    'fade in',
    'fade out',
    'fade audio',
    'fade mp3',
    'remove click',
    'soften ending',
    'crossfade curve',
    'ringtone fade',
  ],
  related: [
    'media/audio-trimmer',
    'media/audio-volume',
    'media/normalize-audio',
    'media/audio-to-wav',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file into samples; an uncompressed WAV is read directly.',
    'The first and last samples of the fades are exactly silent. Smooth (equal power) follows a quarter sine, the S-curve eases in and out, and linear rises in a straight line.',
    'The faded audio is written as a WAV file in a background worker.',
  ],
  faq: [
    {
      q: 'Which curve should I use?',
      a: 'Smooth (equal power) sounds natural for music and speech. The S-curve starts and ends more gently, which suits long fades. Linear can sound as if it drops away suddenly at the end, but it is what some editors expect.',
    },
    {
      q: 'What if the fades are longer than the clip?',
      a: 'They cover the whole clip and overlap, so the clip rises and falls without ever reaching full level.',
    },
    {
      q: 'Why is the result a WAV file?',
      a: 'The tool writes uncompressed WAV so that fading costs no extra quality. Convert it to a smaller format afterwards if you need one.',
    },
    {
      q: 'How long a file can I fade?',
      a: 'Up to about 23 minutes of 48 kHz stereo, and files up to 512 MB, because the decoded audio is held in memory.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    action: 'Fade in or out',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
