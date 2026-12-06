import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-spectrogram',
  category: 'media',
  title: 'Audio Spectrogram',
  description:
    'See which frequencies an audio file holds over time, and find its strongest frequency and the nearest musical note.',
  intro:
    'A spectrogram shows sound as a picture: time runs left to right, pitch runs bottom to top, and brightness shows loudness. It makes hum, hiss, a whistle, a bird call or a missing top end easy to spot, and shows whether a file really holds the frequencies its format claims.\n\nChoose the window size to trade sharp timing for fine pitch, a logarithmic or linear frequency scale, the range of levels shown and one of four colour maps. The readout gives the strongest frequency across the whole file with its nearest note. Save the picture, axes included, as a PNG.',
  keywords: [
    'spectrum analyzer',
    'frequency analyzer',
    'fft',
    'sonogram',
    'pitch detector',
    'find frequency',
    'audio analysis',
    'hum',
    'note finder',
  ],
  related: [
    'media/audio-inspector',
    'media/audio-waveform-image',
    'media/tone-generator',
    'media/frequency-sweep',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser decodes the file into samples, and every channel is mixed into one.',
    'A background worker takes 1,200 evenly spaced moments, applies a Hann window around each and runs a fast Fourier transform, once for every window size so switching is instant.',
    'Levels are in dB where a full-scale sine reads 0; each pixel row reads the level at its frequency, between the nearest two bins.',
    'The strongest frequency comes from the average spectrum of the whole file over a 16,384-sample window, refined between bins.',
  ],
  faq: [
    {
      q: 'Which window size should I pick?',
      a: 'At 48 kHz, 2,048 samples separates frequencies about 23 Hz apart and blurs time over about 43 ms. Choose 8,192 to tell close low notes apart, or 512 to see drum hits and clicks sharply.',
    },
    {
      q: 'Is the strongest frequency the pitch of the music?',
      a: 'It is the single frequency with the most energy across the whole file. For a whistle or a test tone that is the pitch; for a voice or an instrument it may be a harmonic instead of the note you hear.',
    },
    {
      q: 'Can I tell if an MP3 was made from a low-quality source?',
      a: 'Often, yes: a file whose picture goes dark above 16 kHz, with a sharp edge, was encoded at a low bitrate at some point, even if its current bitrate is high.',
    },
    {
      q: 'How long a file can it show?',
      a: 'Up to about 23 minutes of stereo at 48 kHz, and files up to 512 MB. A long file is shown whole: each column is one window of sound at its moment, so in a long file the moments are further apart and a click or short sound between two of them may not appear.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Spectrogram',
    intent: 'inspect',
    relevance: 20,
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
