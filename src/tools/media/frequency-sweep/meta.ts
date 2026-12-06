import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'frequency-sweep',
  category: 'media',
  title: 'Frequency Sweep Generator',
  description:
    'Glide a tone smoothly from one frequency to another to test speakers, headphones, a room or your hearing.',
  intro:
    'A sweep runs a tone from low to high (or back down) over a time you choose. Play it through a speaker and listen for where the sound drops away, buzzes or rattles; play it through headphones to hear roughly where your hearing tops out.\n\nThe glide can move evenly in octaves, the usual choice because it gives bass and treble the same time, or evenly in hertz. Keep the volume low to start: high frequencies at full level can hurt ears and damage tweeters. The sweep can be saved as a WAV file for measurement software.',
  keywords: [
    'sweep tone',
    'chirp',
    'sine sweep',
    'log sweep',
    'speaker test',
    'hearing test',
    'subwoofer test',
    'room resonance',
    '20 hz to 20 khz',
  ],
  faq: [
    {
      q: 'Is this a medical hearing test?',
      a: 'No. Phone and laptop speakers, headphones and their volume settings all change what you hear, so treat the frequency where the sound disappears as a rough guide only. See an audiologist for a real test.',
    },
    {
      q: 'Why do low frequencies seem quieter?',
      a: 'The file holds every frequency at the same level, but ears are less sensitive to bass and small speakers cannot move enough air to reproduce it. That fall-off is what a sweep lets you hear.',
    },
    {
      q: 'Which shape of glide should I use?',
      a: 'Even in octaves for listening and for most measurement software, since each octave gets the same time. Even in hertz rushes through the bass and spends most of the time in the treble.',
    },
    {
      q: 'Can the sweep go downwards?',
      a: 'Yes: make the “From” frequency higher than the “To” frequency.',
    },
  ],
  preset: { of: 'media/tone-generator', values: { mode: 'sweep', duration: 20 } },
});
