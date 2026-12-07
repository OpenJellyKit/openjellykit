import { defineTool } from '@/lib/tool';

/*
 * A preset: renders media/audio-to-mp3 tuned to 320 kbps CBR so lossless FLAC tracks keep maximum
 * MP3 fidelity while playing on any phone or car stereo.
 */
export default defineTool({
  slug: 'flac-to-mp3',
  category: 'media',
  title: 'FLAC to MP3 Converter',
  description:
    'Convert lossless FLAC music into high-quality 320 kbps MP3 files locally in your browser with LAME. Supports batch conversion and zip download.',
  intro:
    'Lossless FLAC archives sound great at home, yet car stereos, older players and phone storage often call for compact MP3s. Drop one or more FLAC tracks here to encode them at 320 kbps CBR — the highest standard MP3 bitrate — using a self-hosted LAME encoder right in your browser.\n\nSwitch to 192 kbps or V0 variable bitrate anytime, convert an entire album at once and download the tracks as a single zip. Nothing is uploaded.',
  keywords: [
    'convert flac to mp3',
    'flac to 320kbps mp3',
    'lossless flac to mp3',
    'batch flac to mp3',
    '.flac to .mp3',
    'shrink flac to mp3',
    'flac audio converter',
  ],
  faq: [
    {
      q: 'Why does FLAC to MP3 default to 320 kbps?',
      a: 'People starting from lossless FLAC usually want maximum fidelity. 320 kbps CBR is the highest standard MP3 bitrate; you can switch to V0 VBR or 192 kbps if you want smaller files.',
    },
    {
      q: 'Can I convert a whole FLAC album at once?',
      a: 'Yes. Drop all the tracks together — they encode sequentially in a background worker and can be downloaded individually or bundled into one zip.',
    },
    {
      q: 'What happens to 96 kHz or 24-bit FLAC files?',
      a: 'Your browser decodes the FLAC into floating-point audio, maps sample rates above 48 kHz cleanly to 48 kHz or 44.1 kHz (the MP3 limit), and folds surround layouts down to balanced stereo.',
    },
    {
      q: 'Does it work offline?',
      a: 'Yes, after the first run caches the ~130 KB self-hosted LAME encoder in your browser.',
    },
  ],
  accepts: {
    kinds: ['audio/flac'],
    action: 'Convert to MP3',
    intent: 'convert',
    relevance: 80,
    bestFor: ['audio/flac'],
  },
  produces: { kinds: ['audio/mpeg'] },
  preset: { of: 'media/audio-to-mp3', values: { mode: 'cbr', bitrate: '320' } },
});
