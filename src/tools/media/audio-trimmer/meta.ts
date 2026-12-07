import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audio-trimmer',
  category: 'media',
  title: 'Audio Trimmer',
  description:
    'Cut an audio file, or the soundtrack of a video, down to the part you want and save it as a WAV file.',
  intro:
    'Trim silence from the start of a recording, cut a ringtone out of a song, or keep just the answer from a long interview. Enter where the clip should start and end and download the result.\n\nThe audio is decoded by your own browser and cut at the exact sample, then saved as an uncompressed WAV file, so the cut itself adds no further loss. Nothing is uploaded and no extra engine is downloaded.',
  keywords: [
    'trim audio',
    'cut audio',
    'mp3 cutter',
    'audio cutter',
    'crop audio',
    'ringtone maker',
    'clip audio',
    'shorten song',
    'trim mp3 to wav',
    'sound',
    'music',
  ],
  related: [
    'media/ringtone-maker',
    'media/audio-to-mp3',
    'media/audio-fade',
    'media/audio-to-wav',
    'media/normalize-audio',
    'media/extract-audio-from-video',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser decodes the file into samples; an uncompressed WAV is read directly. Which compressed formats open depends on the browser.',
    'The samples between the start and end times are copied out, cut at the nearest sample, in a background worker.',
    'The clip is written as a WAV file and offered as a download. Nothing is sent over the network at any point.',
  ],
  faq: [
    {
      q: 'How do I write the start and end times?',
      a: 'As seconds (90 or 12.5), minutes and seconds (1:30), or hours, minutes and seconds (1:02:03). Leave the end empty to keep everything up to the end of the file.',
    },
    {
      q: 'Why is the result a WAV file, and larger than my MP3?',
      a: 'The tool cuts decoded audio and writes it uncompressed, which is exact to the sample and loses nothing more, but takes about ten times the space of an MP3. Compress it again with another tool if you need a small file.',
    },
    {
      q: 'Can I trim the audio from a video file?',
      a: 'Yes, if your browser can decode the soundtrack of the video, as it can for most MP4 and WebM files. The picture is dropped and the selected part of the sound is saved.',
    },
    {
      q: 'How long a file can I trim?',
      a: 'Up to about 23 minutes of 48 kHz stereo, and files up to 512 MB, because the whole file is decoded into memory before it is cut.',
    },
  ],
  accepts: {
    kinds: ['audio/*', 'video/*'],
    maxFiles: 1,
    action: 'Trim',
    intent: 'edit',
    relevance: 80,
    bestFor: ['audio/mpeg', 'audio/wav'],
  },
  produces: { kinds: ['audio/wav'] },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
