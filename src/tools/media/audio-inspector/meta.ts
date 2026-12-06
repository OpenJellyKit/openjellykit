import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-inspector',
  category: 'media',
  title: 'Audio File Inspector',
  description:
    'See an audio file’s format, codec, length, sample rate, channels, bitrate, tags, cover art and levels, with its waveform.',
  intro:
    'Before you upload a track, send a recording to a client or load a file into an editor, check what it really is. Drop an audio file to see its container and codec, exact length, sample rate, channels, bit depth and bitrate, whether the bitrate is constant or variable, and the encoder that made it.\n\nThe tags (title, artist, album, track and the rest) are listed as the file stores them, with any embedded cover art. The audio is then decoded to measure its peak and RMS level, count samples at full scale, and draw the waveform. The file never leaves your device.',
  keywords: [
    'audio metadata',
    'id3 viewer',
    'mp3 tags',
    'bitrate checker',
    'sample rate checker',
    'codec info',
    'mediainfo',
    'vorbis comments',
    'flac info',
    'm4a info',
  ],
  related: [
    'media/audio-spectrogram',
    'media/audio-waveform-image',
    'media/audio-to-wav',
    'media/normalize-audio',
    'media/extract-audio-from-video',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The headers are read straight from the file, a slice at a time: RIFF and AIFF chunks, MPEG frame headers with Xing and VBRI, FLAC metadata blocks, Ogg pages, and MP4 boxes.',
    'Tags are read from ID3v1 and ID3v2 (2.2 to 2.4), Vorbis comments, RIFF INFO lists and iTunes-style MP4 atoms.',
    'Your browser then decodes the audio, and a background worker measures the peak, the RMS level and the samples at full scale, and outlines the waveform.',
  ],
  faq: [
    {
      q: 'Which formats can it read?',
      a: 'Headers and tags of MP3, WAV (including RF64), AIFF, FLAC, Ogg Vorbis, Opus and FLAC, M4A and other MPEG-4 audio, and ADTS AAC. WebM and Matroska are recognised but their details come from decoding. Levels and the waveform need a format your browser can decode.',
    },
    {
      q: 'Why is the bitrate different from what my player says?',
      a: 'For variable-bitrate files the figure is the average over the whole file, worked out from its size and length. Players often show the bitrate of the moment instead.',
    },
    {
      q: 'What do the samples at full scale mean?',
      a: 'They are samples at the very top of what the file can hold. A few are harmless; long runs of them usually mean the audio was clipped, which sounds harsh.',
    },
    {
      q: 'How large a file can it handle?',
      a: 'The headers of any file up to 2 GB. Levels and the waveform need the audio decoded in memory: up to about 23 minutes of stereo at 48 kHz.',
    },
  ],
  accepts: {
    kinds: ['audio/*'],
    maxFiles: 1,
    action: 'Inspect audio',
    intent: 'inspect',
    relevance: 40,
  },
  limits: { maxInputBytes: 2 * 1024 * 1024 * 1024, warnBytes: 200 * 1024 * 1024 },
});
