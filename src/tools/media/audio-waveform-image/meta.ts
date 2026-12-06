import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-waveform-image',
  category: 'media',
  title: 'Audio Waveform Image Maker',
  description:
    'Draw the waveform of an audio file as a PNG or SVG image, with your own colours, bar style and size.',
  intro:
    'A waveform makes a podcast cover, a track page, a video thumbnail or a slide look like sound. Drop an audio file and get its shape as bars, rounded bars or a solid outline, in any colour, on a transparent or coloured background.\n\nSet the exact size in pixels, choose the mix of all channels or just the left or right one, and scale the drawing to the loudest moment or to full scale. Download a PNG, or an SVG that stays sharp at any size and can be recoloured later in a design program.',
  keywords: [
    'soundwave image',
    'waveform png',
    'waveform svg',
    'audio visualizer',
    'podcast artwork',
    'sound wave art',
    'audiogram',
    'mp3 waveform',
  ],
  related: [
    'media/audio-spectrogram',
    'media/audio-inspector',
    'media/audio-trimmer',
    'media/normalize-audio',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser decodes the file into samples; an uncompressed WAV is read directly.',
    'A background worker splits the sound into 8,192 slices and notes the highest and lowest sample of each.',
    'Each bar or pixel column covers a run of those slices and spans from their lowest to their highest point, so short peaks are never missed.',
    'The PNG is painted from the same shapes the SVG lists, so both downloads match the preview.',
  ],
  faq: [
    {
      q: 'Why does a quiet file fill the whole height?',
      a: '“Scale to the loudest peak” is on, so the loudest moment touches the edges. Turn it off to draw against full scale, where a quiet file looks quiet.',
    },
    {
      q: 'How big can the image be?',
      a: 'Up to 4,000 by 1,000 pixels. That keeps the PNG within what every browser, including Safari on iPhone, can draw. An SVG can be scaled up as far as you like afterwards.',
    },
    {
      q: 'Which audio files work?',
      a: 'Any file your browser can play: MP3, WAV, M4A, AAC and FLAC everywhere, Ogg and Opus in Chrome, Edge, Firefox and Safari 17 or later. Files up to 512 MB and about 23 minutes of stereo at 48 kHz.',
    },
    {
      q: 'Can I draw an animated waveform for a video?',
      a: 'No, this makes one still image of the whole file. Trim the audio first if you want the shape of only part of it.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Draw waveform image',
    intent: 'create',
    relevance: 20,
  },
  produces: { kinds: ['image/png', 'image/svg+xml'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
