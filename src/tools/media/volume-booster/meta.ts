import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders media/audio-volume with a boost of +6 dB, for recordings that
 * are simply too quiet. The host refuses a boost that would clip unless told otherwise.
 */
export default defineTool({
  slug: 'volume-booster',
  category: 'media',
  title: 'Volume Booster for Audio Files',
  description:
    'Turn up a recording that is too quiet by a set number of decibels, +6 dB to start. If its peaks would clip, the page stops and says how far you can go.',
  intro:
    'A lecture recorded from the back of the room, a voice note you can barely hear on a phone speaker, a podcast guest who sat too far from the microphone: drop the file here and it comes back louder. The page starts at +6 dB, about twice the signal level; type a bigger number for a bigger lift.\n\nLoudness has a ceiling. If the boost would push the loudest moments past full scale, which sounds harsh and crackly, the page stops instead of saving and tells you the largest boost that stays clean. You can then pick that, or allow the clipping on purpose. The louder file is saved as a WAV, made in your browser without uploading anything.',
  keywords: [
    'boost audio volume',
    'make a recording louder',
    'increase mp3 volume',
    'louder voice recording',
    'audio amplifier',
    'quiet audio fix',
    'raise volume',
    'db boost',
  ],
  faq: [
    {
      q: 'How many decibels should I add?',
      a: 'Start with the +6 dB this page opens with, which roughly doubles the signal. If the result is still quiet, try +10 or +12 dB; if the page says that would clip, use the figure it suggests.',
    },
    {
      q: 'Why does it refuse to boost my file?',
      a: 'Because the loudest moments would go past full scale and be flattened, which you hear as distortion. The message names the largest boost that avoids it. A file whose peaks already reach the top cannot be made louder this way without clipping.',
    },
    {
      q: 'Can I boost it anyway and accept some clipping?',
      a: 'Yes. Turn off Stop if the result would clip, and the boost goes ahead with its peaks cut flat. A little clipping on rare peaks can be hard to hear; a lot sounds rough.',
    },
    {
      q: 'Can I boost several files at once?',
      a: 'Yes. Drop them in together and each is raised by the same amount; with more than one you can download them as a zip. Each is checked for clipping on its own.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    action: 'Make louder',
    intent: 'edit',
    relevance: 45,
  },
  produces: { kinds: ['audio/wav'] },
  preset: { of: 'media/audio-volume', values: { change: 6 } },
});
