import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-to-wav',
  category: 'media',
  title: 'Audio to WAV Converter',
  description:
    'Turn MP3, M4A, OGG, FLAC or a video soundtrack into an uncompressed WAV file at the bit depth and sample rate you choose.',
  intro:
    'Many editors, samplers, transcription programs and hardware players want plain WAV. Drop in compressed audio, or a video whose soundtrack you need, pick 16-bit, 24-bit or 32-bit float, and download an uncompressed WAV.\n\nThe file is decoded by your own browser and written out in this page, so nothing is uploaded. Converting to WAV cannot restore detail that a lossy format such as MP3 already threw away; it only makes the audio easier for other programs to use.',
  keywords: [
    'mp3 to wav',
    'm4a to wav',
    'flac to wav',
    'ogg to wav',
    'opus to wav',
    'video to wav',
    'uncompressed audio',
    'pcm',
    'decode audio',
    'sample rate converter',
  ],
  related: [
    'media/audio-to-mp3',
    'media/wav-to-mp3',
    'media/mp3-to-wav',
    'media/audio-to-opus',
    'media/audio-trimmer',
    'media/normalize-audio',
    'media/stereo-mono-converter',
    'media/audio-volume',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'An uncompressed WAV is read directly. Any other file is decoded by the browser, so the formats that work are the ones your browser can play.',
    'The original sample rate is kept where it can be read from the file; otherwise the audio is decoded at 48 kHz. Choosing a rate resamples with a band-limited filter.',
    'The samples are written out as a standard WAV in a background worker and offered as a download.',
  ],
  faq: [
    {
      q: 'Which files can I convert?',
      a: 'Whatever your browser can decode: MP3, AAC and M4A, WAV, FLAC and Ogg Vorbis almost everywhere, Opus and Ogg in Safari from version 17, and the soundtrack of most MP4 and WebM videos. If the browser cannot read a file, the tool says so.',
    },
    {
      q: 'Which bit depth should I choose?',
      a: '16-bit is CD quality and what most programs expect. 24-bit gives more room for later editing. 32-bit float keeps every value exactly as decoded, including peaks above full scale, which 16 and 24-bit files clip.',
    },
    {
      q: 'Is there a length limit?',
      a: 'Decoded audio takes much more memory than the file, so the tool takes up to about 23 minutes of 48 kHz stereo (longer at lower rates or in mono) and files up to 512 MB. Longer recordings are refused with a message.',
    },
    {
      q: 'Will the WAV sound better than the MP3?',
      a: 'No. It sounds the same, because it holds exactly what the MP3 decodes to. WAV is useful because more programs accept it and editing it loses nothing further.',
    },
  ],
  accepts: {
    kinds: ['audio/*', 'video/*'],
    action: 'Convert to WAV',
    intent: 'convert',
    relevance: 50,
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
