import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'tone-generator',
  category: 'media',
  title: 'Tone Generator',
  description:
    'Play a sine, square, sawtooth or triangle tone at any frequency and level, and save it as a WAV file.',
  intro:
    'Tune an instrument against an exact A440, check which frequencies your speakers or ears can reach, find a rattle in a room, or make a test signal for audio gear. Pick a waveform, type the frequency to a hundredth of a hertz and set the level in dBFS.\n\nPlay it straight away, or download it as a WAV of up to ten minutes at 44.1, 48 or 96 kHz. The same tool also makes sweeps between two frequencies and binaural beats. The readout names the nearest musical note and the tone’s wavelength.',
  keywords: [
    'test tone',
    'sine wave',
    'square wave',
    'frequency generator',
    'signal generator',
    'hz',
    'a440',
    'tuning note',
    'online oscillator',
  ],
  related: [
    'media/frequency-sweep',
    'media/binaural-beats',
    'media/dtmf-tone-generator',
    'media/noise-generator',
    'media/audio-spectrogram',
    'media/metronome',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Every sample is calculated from the waveform’s formula and the exact time since the tone began, so the pitch does not drift over a long tone.',
    'Square and sawtooth waves are smoothed at each jump so that high notes do not fold back as unwanted lower tones (aliasing).',
    'Each tone fades in and out over 5 milliseconds, which removes the click a sudden start or stop would make.',
    'Playing renders the sound a quarter of a second ahead of the speaker; the WAV download is written in a background worker.',
  ],
  faq: [
    {
      q: 'What is the highest frequency I can make?',
      a: 'Just under half the sample rate: 22,050 Hz at 44.1 kHz, 24,000 Hz at 48 kHz and 48,000 Hz at 96 kHz. Playing back uses your device’s own rate, usually 48 kHz, and most speakers and ears stop well before 20,000 Hz.',
    },
    {
      q: 'Why does the volume go only up to 0 dBFS?',
      a: '0 dBFS is the loudest a digital file can hold. How loud it is in the room depends on your device’s volume, so start that low.',
    },
    {
      q: 'Is the frequency exact?',
      a: 'The file is calculated exactly at the frequency you type. What you hear also depends on your device’s clock, which is usually accurate to well under a hertz.',
    },
    {
      q: 'How long can a tone be?',
      a: 'Up to 10 minutes. A longer test can play the file on repeat in any media player.',
    },
  ],
  produces: { kinds: ['audio/wav'] },
});
