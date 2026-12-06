import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'hearing-test',
  category: 'media',
  title: 'Hearing Range Test: 20 Hz to 20 kHz',
  description:
    'Play tones from 20 Hz to 20 kHz at a level you set, say which ones you hear, and see the range you can hear on this device.',
  intro:
    'Find out which tones you can hear through your own headphones or speakers. Set a comfortable level once, then play each of 22 tones from 20 Hz to 20,000 Hz, starting at 1,000 Hz, and answer “I hear it” or “I do not hear it”. The tones are closest together from 10,000 Hz up, where most people’s hearing and many speakers stop.\n\nThe result is the lowest and highest tone you heard, with every answer listed. It describes what you heard on this device at this volume, not your hearing in general: a speaker that cannot play a tone makes it silent for anyone. It is not a medical test.',
  keywords: [
    'frequency hearing test',
    'high frequency hearing test',
    'hearing range',
    'audible range',
    'mosquito tone',
    'can you hear this',
    'headphone frequency response',
    'hz test',
  ],
  related: [
    'media/speaker-test',
    'media/tone-generator',
    'media/frequency-sweep',
    'media/noise-generator',
  ],
  howItWorks: [
    'Each tone is a two-second sine wave made on the spot and played on both channels, fading in and out over 50 milliseconds so it starts and ends without a click.',
    'Every tone plays at the same signal level, set by you and starting low at −30 dBFS. The same level does not sound equally loud: ears are most sensitive between about 1,000 and 5,000 Hz, so the lowest and highest tones sound quieter. Nothing plays until you press Play tone.',
    'A sound output carries only frequencies below half its sample rate. The page reads the rate when you first play and leaves out any tone the output cannot carry, saying which.',
    'Your answers stay on this page and are forgotten when you close it.',
  ],
  faq: [
    {
      q: 'Is this a real hearing test?',
      a: 'No. It shows which tones you heard on this device at this volume, which depends on the speakers or headphones as much as on your ears. It cannot tell you anything about your health; a hearing professional can test your hearing properly.',
    },
    {
      q: 'Why can I not hear 20 Hz or the highest tones?',
      a: 'Small speakers, laptops and phones seldom play 20 Hz at all, and many stop before 18,000 Hz. The upper limit of hearing also falls gradually for most people over the years. Headphones usually reach further at both ends.',
    },
    {
      q: 'Should I turn the volume up for tones I cannot hear?',
      a: 'No. Leave the volume where a middle tone is comfortable. A high tone can be loud even when you hear little of it, and a sudden loud tone is unpleasant and can harm small speakers.',
    },
    {
      q: 'Why are some of the highest tones missing?',
      a: 'Your output runs at a sample rate too low to carry them. An output at 32,000 samples a second, for example, can carry nothing at or above 16,000 Hz, so those tones are left out and the page says so.',
    },
  ],
});
