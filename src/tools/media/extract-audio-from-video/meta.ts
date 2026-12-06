import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-audio-from-video',
  category: 'media',
  title: 'Extract Audio From Video',
  description:
    'Save the soundtrack of a video as a WAV or MP3 file, whole or between two times, with optional fades and a mono mix.',
  intro:
    'A talk you want to listen to on a walk, a song from a phone video, dialogue to transcribe or edit: drop the video and get its sound as an uncompressed WAV for editing or a compact MP3 for everyday listening.\n\nType a start and end time to keep only part of it, add a fade in or out, and mix it to mono if you like. The video is decoded by your own browser, and MP3 encoding runs LAME locally on your device, so nothing is uploaded.',
  keywords: [
    'video to audio',
    'video to wav',
    'mp4 to wav',
    'mov to wav',
    'webm to wav',
    'rip audio',
    'get sound from video',
    'soundtrack',
    'extract soundtrack',
  ],
  related: [
    'media/video-to-mp3',
    'media/audio-to-mp3',
    'media/audio-trimmer',
    'media/audio-inspector',
    'media/normalize-audio',
    'media/stereo-mono-converter',
    'media/audio-to-wav',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser’s own decoder reads the soundtrack out of the video into samples, at the rate it was recorded at where the file says so.',
    'The cut, the mono mix and the fades are applied to those samples.',
    'For WAV (the default), the result is written uncompressed in a background worker so nothing is lost in a second round of compression. For MP3, a self-hosted LAME WebAssembly worker encodes the audio at the bitrate you choose.',
  ],
  faq: [
    {
      q: 'Which video formats work?',
      a: 'Whatever your browser can play: MP4 and MOV with AAC sound in every current browser, WebM in Chrome, Edge and Firefox (and Safari 17 or later). If a file will not open, the tool says so; try another browser.',
    },
    {
      q: 'Can it save MP3 instead of WAV?',
      a: 'Yes. Pick MP3 under Save as and choose a bitrate from 128 to 320 kbps — or open Video to MP3 to start with MP3 already selected. WAV 16-bit stays the default when you want an uncompressed file for editing.',
    },
    {
      q: 'Is the sound re-encoded?',
      a: 'With WAV, it is decoded and saved uncompressed, so it loses nothing more than the video’s own compression already took (about 10 MB a minute for 16-bit stereo at 44.1 kHz). With MP3, LAME encodes the decoded soundtrack into a much smaller file (~1.4 MB a minute at 192 kbps).',
    },
    {
      q: 'How long a video can it handle?',
      a: 'Up to about 23 minutes of stereo sound at 48 kHz, and files up to 1 GB, because the whole soundtrack is held in memory. The limit applies to the whole video even when you keep only part of it, so cut a longer video first.',
    },
    {
      q: 'What if the video has no sound?',
      a: 'The tool tells you there is no audio in the file instead of saving a silent one.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    action: 'Extract audio',
    intent: 'extract',
    relevance: 70,
  },
  produces: { kinds: ['audio/wav', 'audio/mpeg'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
