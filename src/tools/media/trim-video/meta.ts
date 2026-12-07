import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'trim-video',
  category: 'media',
  title: 'Trim Video',
  description:
    'Cut a clip out of a video by scrubbing a preview: a fast lossless cut at a keyframe, or an exact cut on any frame.',
  intro:
    'Keep the moment and lose the rest: drop a video, scrub the preview to where the clip should start and end (or type the times), and save just that part.\n\nA fast cut copies the picture and sound untouched, so it takes seconds and keeps the original quality, but it starts at the keyframe at or before your start, and the tool shows you exactly where before you save. An exact cut starts on the frame you chose and re-encodes the picture with your browser’s own encoder. You see the real cut points and the estimated size first, and the video never leaves your device.',
  keywords: [
    'cut video',
    'video cutter',
    'clip video',
    'shorten video',
    'trim mp4',
    'cut mov',
    'split video',
    'video clipper',
    'lossless cut',
    'keyframe',
  ],
  related: [
    'media/video-merger',
    'media/mute-video',
    'media/rotate-flip-video',
    'media/compress-video',
    'media/video-to-gif',
    'media/extract-audio-from-video',
    'media/video-frame-extractor',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The video’s index is read to learn its length and where its keyframes are: the frames a player can start from without any before them.',
    'A fast cut copies every picture and sound sample from the keyframe at or before your start up to your end into a new MP4, and marks in the file exactly where playback starts and stops.',
    'An exact cut decodes from that keyframe, keeps the frames from your start on, and encodes them again with your browser’s WebCodecs encoder, a keyframe every 2 seconds; the sound is copied when it can be.',
    'Picture and sound are cut at the same time, so they stay in sync.',
  ],
  faq: [
    {
      q: 'Why does a fast cut start a little earlier than I chose?',
      a: 'Compressed video stores most frames as changes from earlier ones, so a copy can only begin at a keyframe, usually every one to ten seconds. The tool shows that real start before you save. Choose Exact to start on the very frame you picked.',
    },
    {
      q: 'Does trimming lower the quality?',
      a: 'A fast cut of an MP4 or MOV does not: the picture and sound are copied untouched. An exact cut, and any cut of other formats such as WebM, re-encodes the picture at a bit rate close to the original’s, which loses a little detail.',
    },
    {
      q: 'Which browsers can make an exact cut?',
      a: 'Exact cuts need WebCodecs: current Chrome, Edge and Safari, and Firefox on computers. Fast cuts of MP4 and MOV files work in every current browser. If yours cannot re-encode, the tool says so.',
    },
    {
      q: 'How large a video can I use?',
      a: 'Files up to 1 GB. The clip is assembled in your browser’s memory, so on a phone a few hundred megabytes is the safer limit.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. It is read, cut and written by your own browser, and nothing leaves your device. Subtitles, chapters and tags such as the recording place are not copied into the clip.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Trim',
    intent: 'edit',
    relevance: 85,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
