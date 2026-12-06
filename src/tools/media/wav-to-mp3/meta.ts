import { defineTool } from '@/lib/tool';

/*
 * A preset of media/audio-to-mp3 tuned for turning large uncompressed WAV files into
 * 192 kbps constant-bitrate MP3s that are roughly 85% smaller while staying clear.
 */
export default defineTool({
  slug: 'wav-to-mp3',
  category: 'media',
  title: 'WAV to MP3 Converter',
  description:
    'Shrink uncompressed WAV recordings into compact 192 kbps MP3 files locally in your browser with LAME. Supports batch conversion and zip download.',
  intro:
    'Uncompressed WAV exports from a recorder, synth or audio editor quickly eat up storage and bounce off email attachment limits. Drop one or more WAV files here and each turns into a 192 kbps MP3 at roughly a seventh of the size, ready to email, share or load onto a portable player.\n\nEvery WAV is parsed directly at full bit depth (16-bit, 24-bit or 32-bit float) and encoded with LAME inside your browser. Nothing is uploaded, and you can switch to 320 kbps, VBR quality or mono whenever a project calls for it.',
  keywords: [
    'convert wav to mp3',
    'wave to mp3',
    'pcm to mp3',
    'compress wav to mp3',
    'batch wav to mp3',
    'shrink wav file',
    '192 kbps mp3',
    '320 kbps mp3',
  ],
  faq: [
    {
      q: 'How much smaller is the MP3 than the WAV?',
      a: 'A 16-bit stereo WAV at 44.1 kHz takes about 10 MB per minute. At the default 192 kbps CBR setting, the MP3 takes about 1.4 MB per minute — roughly an 85% reduction.',
    },
    {
      q: 'Does it support 24-bit and 32-bit float WAV files?',
      a: 'Yes. The built-in WAV reader decodes 8-bit, 16-bit, 24-bit and 32-bit float PCM directly without rounding down first, then feeds floating-point samples straight into LAME.',
    },
    {
      q: 'Can I convert a whole album of WAV files at once?',
      a: 'Yes. Drop multiple WAV files together; they encode one after another in the background and you can save each MP3 separately or grab all of them in a single zip.',
    },
    {
      q: 'Should I use 192 kbps or 320 kbps for music masters?',
      a: '192 kbps sounds transparent to most listeners while staying light. Switch Bitrate to 320 kbps — or pick Variable (VBR) at V0 — when you want maximum fidelity for music distribution.',
    },
    {
      q: 'What happens to 96 kHz or surround WAV files?',
      a: 'MP3 supports up to 48 kHz and two channels. High sample rates like 96 kHz or 88.2 kHz are mapped cleanly to 48 kHz or 44.1 kHz, and quad, 5.1 or 7.1 WAVs are folded down to balanced stereo.',
    },
  ],
  accepts: {
    kinds: ['audio/wav'],
    action: 'Convert to MP3',
    intent: 'convert',
    relevance: 75,
    bestFor: ['audio/wav'],
  },
  produces: { kinds: ['audio/mpeg'] },
  preset: { of: 'media/audio-to-mp3', values: { mode: 'cbr', bitrate: '192' } },
});
