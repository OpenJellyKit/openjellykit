import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'resize-video',
  category: 'media',
  title: 'Resize Video',
  description:
    'Scale a video down to 1080p, 720p, 480p or 360p, or to an exact width and height, keeping its shape.',
  intro:
    'A 4K phone clip is more than a chat app, an email or a slide needs. Drop one or more videos here, pick a preset or type a size, and save smaller copies that play everywhere.\n\nPresets set the shorter side, so portrait and landscape videos both come out the way you expect, and nothing is stretched unless you unlock the shape. A video already smaller than the size you pick is left at its size rather than blown up. The picture is re-encoded by your browser’s own video encoder, at a bit rate scaled to the new size; nothing is uploaded.',
  keywords: [
    'scale video',
    'downscale',
    'video resolution',
    '1080p',
    '720p',
    '480p',
    'shrink video',
    'change video dimensions',
    'make video smaller',
    '4k to 1080p',
  ],
  related: [
    'media/compress-video',
    'media/crop-video',
    'media/video-converter',
    'media/trim-video',
    'media/rotate-flip-video',
    'media/video-metadata',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The video’s index is read for its size and the way it is shown: phones often store the picture sideways with a rotation for players.',
    'The new size is worked out from the shorter side for a preset, or fitted inside your width and height, with both sides even as video encoders require.',
    'Each frame is decoded, drawn at the new size and encoded again with your browser’s WebCodecs encoder, at a bit rate scaled to the smaller picture. The sound is copied when it can be.',
  ],
  faq: [
    {
      q: 'Does resizing lose quality?',
      a: 'The picture is re-encoded, which always loses a little detail, and a smaller picture holds less detail by nature. At the sizes people watch on phones and in chats, 720p and 1080p look sharp.',
    },
    {
      q: 'Can it make a video bigger?',
      a: 'Only if you turn on “Allow enlarging”. By default a video already smaller than the size you choose keeps its size, because enlarging adds no detail and makes the file larger.',
    },
    {
      q: 'Which browsers can resize video?',
      a: 'Resizing needs a browser with video encoders (WebCodecs): current Chrome, Edge and Safari, and Firefox on computers. Other browsers say so instead of producing a file. Files other than MP4 and MOV are read by playing them, which is slower.',
    },
    {
      q: 'How large a video can I use?',
      a: 'Files up to 1 GB each. The new file is assembled in your browser’s memory, so on a phone a few hundred megabytes is the safer limit.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. It is read, scaled and written by your own browser, and nothing leaves your device. Subtitles, chapters and tags such as the recording place are not copied into the new file.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    action: 'Resize',
    intent: 'edit',
    relevance: 50,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
