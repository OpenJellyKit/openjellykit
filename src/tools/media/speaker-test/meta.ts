import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'speaker-test',
  category: 'media',
  title: 'Speaker Test: Left, Right and Stereo',
  description:
    'Play tones through the left, right or both speakers, or a low-to-high sweep, to check that stereo is wired the right way round and hear your range.',
  intro:
    'Check that the left speaker is on the left, that both channels work, and how low and high your speakers or headphones reach. Press Left, Right or Both for three short beeps on that channel, Left, then right for a tone that moves from side to side, or the sweep for a tone that rises from 20 Hz to 20 kHz over fifteen seconds.\n\nThe channel that is sounding is named on the page and to screen readers. The page cannot hear your speakers, so you are the judge: it tells you what to listen for, including how to spot an output that plays everything in mono.',
  keywords: [
    'stereo test',
    'left right audio test',
    'headphone test',
    'sound test',
    'audio channel test',
    'test speakers',
    'frequency sweep',
    'bass test',
    'earphones left right',
  ],
  related: [
    'media/hearing-test',
    'media/tone-generator',
    'media/frequency-sweep',
    'media/noise-generator',
    'media/stereo-mono-converter',
  ],
  howItWorks: [
    'Each test is a stereo sound made on the spot: the tone is written into the left channel, the right channel or both, and the other channel is left silent.',
    'The channel tests use a 440 Hz sine tone, the A above middle C, which every speaker can play. The sweep rises evenly in octaves, so each octave gets the same time.',
    'Every tone fades in and out over 30 milliseconds, so nothing clicks, and the level starts low at −24 dBFS. Stop, Escape, or hiding the page stops the sound.',
    'The number of channels shown is what the browser reports for the output. A mono speaker can still report two, so trust your ears.',
  ],
  faq: [
    {
      q: 'Both Left and Right come out of both speakers. Is something broken?',
      a: 'Your output is playing in mono. Phones with one speaker, many Bluetooth speakers and some accessibility or sound settings mix the two channels together. Try headphones, or look for a mono audio setting in your device’s sound or accessibility settings.',
    },
    {
      q: 'Left plays on the right. What does that mean?',
      a: 'The channels are swapped: headphones worn the other way round, speaker cables crossed, or speakers placed on the wrong sides. Swap them and test again.',
    },
    {
      q: 'Why can I not hear the start or the end of the sweep?',
      a: 'Small speakers cannot play the lowest notes, and many cannot play the highest, and most adults no longer hear the top of the range. Do not turn the volume up to chase a tone you cannot hear: it can still be loud.',
    },
    {
      q: 'Does the page record anything?',
      a: 'No. It only plays sounds it makes itself, after you press a button. It uses no microphone and sends nothing anywhere.',
    },
  ],
});
