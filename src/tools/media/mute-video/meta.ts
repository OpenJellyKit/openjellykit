import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'mute-video',
  category: 'media',
  title: 'Mute Video',
  description:
    'Remove the sound from a video and keep the picture exactly as it was: MP4 and MOV files are not re-encoded.',
  intro:
    'Background noise, a private conversation, music you may not share: drop the video here and get the same video back without its sound track.\n\nFor MP4 and MOV files with H.264, HEVC or AV1 video (what phones and most cameras record), the picture is copied sample for sample, so the quality is exactly the original’s and it takes seconds. Other videos your browser can play, such as WebM recordings, have their picture re-encoded instead, which needs a browser with WebCodecs. The video is read on your device and is never uploaded.',
  keywords: [
    'remove audio from video',
    'remove sound',
    'silent video',
    'strip audio',
    'delete audio track',
    'no sound',
    'mp4 without audio',
    'mute mov',
  ],
  related: [
    'media/trim-video',
    'media/rotate-flip-video',
    'media/extract-audio-from-video',
    'media/compress-video',
    'media/video-metadata',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The file’s index is read to find its picture and sound tracks; nothing else is loaded until it is needed.',
    'For MP4 and MOV, the picture’s compressed samples are copied into a new MP4 with no sound track, untouched, with their timing and rotation.',
    'For other formats, the picture is decoded and encoded again by your browser’s own video codecs, and the tool says so while it works.',
  ],
  faq: [
    {
      q: 'Does removing the sound lower the quality?',
      a: 'Not for MP4 and MOV files with H.264, HEVC or AV1 video: the picture is copied, not re-encoded, so it is identical to the original. Other formats are re-encoded at a bit rate close to the original’s, which loses a little detail.',
    },
    {
      q: 'Which browsers can do it?',
      a: 'MP4 and MOV files work in every current browser. Re-encoding other formats needs WebCodecs: current Chrome, Edge and Safari, and Firefox on computers. Where it is missing, the tool says so.',
    },
    {
      q: 'How large a video can I use?',
      a: 'Files up to 1 GB. The new file is assembled in your browser’s memory, so on a phone a few hundred megabytes is the safer limit.',
    },
    {
      q: 'Is anything else removed?',
      a: 'Only the picture is kept. Subtitles, chapters and tags such as the recording date and place are not copied into the new file.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. It is read and written by your own browser, and nothing leaves your device.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    action: 'Remove sound',
    intent: 'edit',
    relevance: 45,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
