import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-equalizer',
  category: 'media',
  title: 'Audio Equalizer with EQ Presets',
  description:
    'Shape the tone of an audio file with shelves, two parametric bands and cut filters, or a ready preset, and save the result as WAV.',
  intro:
    'Thin bass on a voice memo, a boomy room, a mix that sounds dull or harsh: pick a preset such as Clear voice or Bass boost, or set the bands yourself. Custom mode gives you a low and a high shelf, two peaking bands with their own frequency and width, and optional high-pass and low-pass filters.\n\nThe filters are computed in a background worker with the same arithmetic in every browser, not with the audio effects built into the browser. Nothing is uploaded, and the result is saved as an uncompressed WAV.',
  keywords: [
    'eq',
    'bass boost',
    'treble',
    'tone control',
    'parametric eq',
    'high pass filter',
    'low cut',
    'remove rumble',
    'podcast eq',
    'boost voice',
  ],
  related: [
    'media/vocal-remover',
    'media/normalize-audio',
    'media/audio-volume',
    'media/noise-reduction',
    'media/audio-spectrogram',
    'media/audio-to-wav',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The browser decodes the file into samples; an uncompressed WAV is read directly.',
    'Each band is a second-order filter designed from its frequency, gain and Q. Shelves lift or lower everything beyond their corner; a peaking band acts around its centre; the passes cut below or above their frequency.',
    'Every channel runs through the bands in turn. A band above what the file can hold (half its sample rate) is skipped, since there is nothing there to change.',
    'If boosts would push the loudest peak past full scale, the whole result is lowered to just under it, unless you turn that off. The WAV is written in the worker.',
  ],
  faq: [
    {
      q: 'What do the presets do exactly?',
      a: 'Bass boost lifts the lows below about 100 Hz by up to 6 dB, treble boost lifts the highs above about 6 kHz by up to 6 dB, and the two cuts lower them instead. Clear voice cuts below 80 Hz, dips 250 Hz by 3 dB and lifts 3 kHz by 3 dB. Remove rumble is a steep 80 Hz high-pass; Telephone keeps only about 300 Hz to 3.4 kHz.',
    },
    {
      q: 'What does Q mean?',
      a: 'Q sets how wide a peaking band is. Around 0.7 to 1 is broad and natural; 4 or more is narrow enough to notch out a single whistle or hum without touching the sound around it.',
    },
    {
      q: 'Why is my file quieter after a boost?',
      a: 'Boosting can push peaks past full scale, which would clip. With the clipping guard on, the whole file is lowered just enough to keep the loudest peak under it. Turn the guard off and save as 32-bit float if you want to keep the raw level.',
    },
    {
      q: 'Why is the result a WAV and not an MP3?',
      a: 'The tool writes uncompressed audio so the equalizer is the only change made to the sound. Convert it afterwards if you need a smaller file.',
    },
    {
      q: 'How long a file can I use?',
      a: 'Up to about 23 minutes of 48 kHz stereo, and files up to 512 MB, because the decoded audio is held in memory while it is filtered.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Equalize',
    intent: 'edit',
    relevance: 20,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
