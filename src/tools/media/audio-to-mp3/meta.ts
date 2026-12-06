import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-to-mp3',
  category: 'media',
  title: 'Audio to MP3 Converter',
  description:
    'Convert WAV, M4A, FLAC, OGG, Opus, AAC or AIFF audio to MP3 locally with LAME. Pick CBR bitrate or VBR quality, channels and sample rate.',
  intro:
    'MP3 still plays on every phone, car stereo, podcast app and older player without trouble. Drop in WAV, M4A, FLAC, OGG, Opus, AAC, AIFF or other audio your browser can read, pick a constant bitrate (128 to 320 kbps) or LAME variable bitrate quality (V0 to V9), and download standard MP3 files.\n\nDecoding uses your browser’s own audio engine and encoding runs LAME locally in a background worker, so your recordings never leave your device. Convert one track or a whole folder at once and save them individually or as a zip.',
  keywords: [
    'mp3 converter',
    'convert audio to mp3',
    'flac to mp3',
    'ogg to mp3',
    'opus to mp3',
    'aac to mp3',
    'aiff to mp3',
    'webm to mp3',
    'lame mp3 encoder',
    'vbr mp3',
    'cbr mp3',
    '320 kbps mp3',
  ],
  related: [
    'media/wav-to-mp3',
    'media/m4a-to-mp3',
    'media/video-to-mp3',
    'media/mp3-to-wav',
    'media/audio-to-wav',
    'media/audio-to-opus',
    'media/audio-tag-editor',
    'media/audio-trimmer',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Uncompressed WAV files are read directly; other formats (M4A, FLAC, OGG, Opus, AAC, AIFF and more) are decoded by your browser.',
    'Channels are mixed to mono or stereo when requested, and surround layouts (quad, 5.1, 7.1) are cleanly folded down to stereo so dialogue stays balanced.',
    'A self-hosted WebAssembly build of LAME encodes the samples in a background worker, writing a Xing or Info header frame so players know the exact duration.',
    'The first run downloads the LAME encoder (~130 KB) and caches it so future conversions work offline.',
  ],
  faq: [
    {
      q: 'Should I choose CBR or VBR?',
      a: 'Constant bitrate (CBR) at 192 kbps is a safe default that every player and hardware stereo seeks accurately. Variable bitrate (VBR) at V2 gives comparable quality in a slightly smaller file by spending fewer bits on silence and simple passages.',
    },
    {
      q: 'Which bitrate or VBR level should I pick?',
      a: '128 kbps (or V5–V6) is plenty for voice memos, talks and podcasts. 192 kbps (or V2) is transparent for most music. Pick 256 or 320 kbps (or V0) when you want the highest quality MP3 allows.',
    },
    {
      q: 'Which input formats work?',
      a: 'Anything your browser can decode: WAV, M4A/AAC, FLAC, Ogg Vorbis, Opus, WebM, AIFF and existing MP3 files. If a rare codec cannot be read by this browser, the tool reports it clearly without blocking other files in a batch.',
    },
    {
      q: 'Does converting an MP3 to a higher bitrate improve quality?',
      a: 'No. MP3 is lossy, so re-encoding an MP3 cannot recover detail that was already discarded. Start from an uncompressed or lossless source like WAV or FLAC whenever you have one.',
    },
    {
      q: 'Does it work offline?',
      a: 'Yes, after your first conversion. The first run downloads the ~130 KB LAME WebAssembly encoder and saves it in your browser so later runs need no internet connection.',
    },
    {
      q: 'Is there a file size or duration limit?',
      a: 'Decoded PCM audio is held in memory while encoding, so the tool handles up to about 23 minutes of 48 kHz stereo (longer in mono or at lower rates) and files up to 512 MB.',
    },
  ],
  accepts: {
    kinds: ['audio/*', 'video/*'],
    action: 'Convert to MP3',
    intent: 'convert',
    relevance: 55,
  },
  produces: { kinds: ['audio/mpeg'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
