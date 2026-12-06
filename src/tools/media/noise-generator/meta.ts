import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'noise-generator',
  category: 'media',
  title: 'White, Pink and Brown Noise Generator',
  description:
    'Play white, pink or brown noise for as long as you like, with a volume control and a sleep timer, or save it as a WAV file.',
  intro:
    'Steady noise masks the sounds that break concentration or sleep: a neighbour’s television, office chatter, traffic. White noise is bright and hissy, pink noise is softer and sounds like steady rain, and brown noise is a deep rumble like a distant waterfall. Pick one, set the volume and press Play.\n\nThe sleep timer fades the noise out over a few seconds when it runs out. You can also save between 1 second and 10 minutes of any color as a WAV file, mono or stereo, to loop in another player or use in a video or a sound test. Everything is calculated in your browser.',
  keywords: [
    'sleep sounds',
    'focus noise',
    'sound masking',
    'baby sleep',
    'tinnitus',
    'static',
    'rain sound',
    'red noise',
    'brownian noise',
    'test signal',
    'background noise',
  ],
  related: [
    'media/tone-generator',
    'media/binaural-beats',
    'media/frequency-sweep',
    'media/metronome',
    'media/sound-level-meter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'White noise is a stream of independent random samples, so every frequency carries the same power.',
    'Pink noise adds sixteen random values that are redrawn at halving rates (the Voss-McCartney method), which makes the power fall by about 3 dB per octave.',
    'Brown noise sums white noise over time with a slight leak below 20 Hz, so the power falls by about 6 dB per octave without drifting off centre.',
    'Playback loops 20 seconds of noise whose end is crossfaded into its start, so there is no gap or click. A saved file is generated in full, in a background thread.',
  ],
  faq: [
    {
      q: 'Which color should I choose?',
      a: 'It is a matter of taste. Many people find white noise too harsh for long listening and prefer pink for focus or brown for sleep. All three are set to the same average level, so you can switch and compare at the same volume.',
    },
    {
      q: 'Does the noise repeat?',
      a: 'During playback it loops every 20 seconds, which is too long a stretch of random sound for the ear to notice. A saved WAV file is generated fresh from start to end with no repetition.',
    },
    {
      q: 'How long a file can I save?',
      a: 'From 1 second up to 10 minutes, at 44.1 or 48 kHz, as a 16-bit WAV. Ten minutes of stereo at 48 kHz is about 115 MB. For longer listening, use Play with or without the timer.',
    },
    {
      q: 'Does it keep playing in the background?',
      a: 'Yes, while the tab stays open. On a phone, the browser may pause sound when the screen locks or you switch apps; that is decided by the phone, not by this tool.',
    },
    {
      q: 'Is the noise loud enough to damage hearing?',
      a: 'The level depends on your device volume, not just the slider. Start low and keep it comfortable, especially with headphones or near a sleeping child.',
    },
  ],
  produces: { kinds: ['audio/wav'] },
});
