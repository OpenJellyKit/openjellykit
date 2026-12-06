import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'crop-video',
  category: 'media',
  title: 'Crop Video',
  description:
    'Cut a video’s frame down to 9:16, 1:1, 4:5, 16:9, 4:3 or any rectangle, with a live preview of what is kept.',
  intro:
    'Turn a landscape clip into a vertical one for stories and reels, square it for a feed, or cut away a black border, a watermark corner or a messy edge. Drop a video, pick a shape, and the largest centred rectangle of it is drawn over a preview frame.\n\nMove it with the arrow buttons or set its position and size to the pixel, and scrub the preview to check the subject stays inside for the whole clip. The picture is re-encoded by your browser’s own video encoder; nothing is uploaded.',
  keywords: [
    'vertical video',
    'square video',
    'reels',
    'tiktok',
    'instagram',
    'aspect ratio',
    '9:16',
    'remove black bars',
    'cut edges',
    'frame video',
  ],
  related: [
    'media/resize-video',
    'media/rotate-flip-video',
    'media/trim-video',
    'media/compress-video',
    'media/video-converter',
    'media/video-to-gif',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The video’s index is read for its size as shown, so a phone video stored sideways is cropped the way you see it.',
    'A shape gives the largest centred rectangle of it; the numbers are pixels of the shown picture, kept even and inside the frame because video encoders need even sides.',
    'Each frame is decoded, the rectangle is drawn onto a new frame, and that is encoded again with your browser’s WebCodecs encoder. The sound is copied when it can be.',
  ],
  faq: [
    {
      q: 'Can I drag the rectangle?',
      a: 'Not yet: you move it with the arrow buttons, which step a twentieth of the picture at a time, or type its position and size exactly. The preview shows the result as you go.',
    },
    {
      q: 'Does cropping lose quality?',
      a: 'The pixels you keep are not scaled, but the picture is re-encoded, which loses a little detail. The bit rate is scaled to the smaller picture, so the file also gets smaller.',
    },
    {
      q: 'Which browsers can crop video?',
      a: 'It needs a browser with video encoders (WebCodecs): current Chrome, Edge and Safari, and Firefox on computers. Other browsers say so instead of producing a file. Files other than MP4 and MOV are read by playing them, which is slower.',
    },
    {
      q: 'How large a video can I use?',
      a: 'One file up to 1 GB. The new file is assembled in your browser’s memory, so on a phone a few hundred megabytes is the safer limit.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. Your browser reads, crops and writes it, and nothing leaves your device. Subtitles, chapters and tags such as the recording place are not copied into the new file.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Crop',
    intent: 'edit',
    relevance: 50,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
