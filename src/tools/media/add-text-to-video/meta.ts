import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-text-to-video',
  category: 'media',
  title: 'Add Text and Captions to Video',
  description:
    'Burn up to 10 captions into a video, each with its own times, place, size, colour and outline or box, and preview a frame before you save.',
  intro:
    'Put a title on a clip, a name under a speaker or a line of subtitles over a scene. Type each caption, say from when until when it shows, choose where it sits and how it looks, and check it on a frame of the video before saving.\n\nThe text is drawn into the picture itself, so it shows in every player and on every site, and cannot be turned off. Any language works, including right-to-left scripts and emoji, as far as the fonts on your device have the letters. Everything happens in your browser and nothing is uploaded.',
  keywords: [
    'text on video',
    'burn subtitles',
    'video title',
    'add words to video',
    'hardcode subtitles',
    'lower third',
    'video text overlay',
  ],
  related: [
    'media/trim-video',
    'media/video-looper',
    'media/video-speed-changer',
    'media/compress-video',
    'media/video-volume-booster',
    'image/add-text-to-image',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each caption is wrapped to the width of the picture, sized from its height and drawn once, with its outline or box, onto an image of its own using the fonts on your device.',
    'The video is decoded frame by frame with your browser’s WebCodecs decoder. Every caption whose time span covers a frame is drawn over it, from its start up to just before its end, and the frame is encoded again. The sound of an MP4 or MOV is copied as it is.',
    'The preview takes a frame from the video at the time you choose and draws the same caption images over it, at the size the video will be saved at, so what you see is what will be saved.',
  ],
  faq: [
    {
      q: 'Why does the text look different on another computer?',
      a: 'Captions are drawn with the fonts installed on the device that saves the video, so the same settings can give slightly different letter shapes and widths elsewhere. Once saved, the video looks the same everywhere: the text is part of the picture.',
    },
    {
      q: 'Can I drag a caption into place?',
      a: 'No. Choose one of nine positions, then move it by a percentage of the picture’s width or height; the preview shows exactly where it lands. Times are typed in, such as 5, 0:05 or 1:02.5.',
    },
    {
      q: 'Does it work with Arabic, Hebrew, Chinese or emoji?',
      a: 'Yes, as far as your device has fonts for them. Right-to-left lines read right to left, line breaks you type are kept, and long lines wrap to fit the picture.',
    },
    {
      q: 'What are the limits?',
      a: 'Files up to 1 GB and videos up to 30 minutes long, with at most 10 captions of up to 500 characters each. Every frame is re-encoded, which takes a while for long or large videos.',
    },
    {
      q: 'Which browsers can do it?',
      a: 'It needs WebCodecs to decode and encode video, as in current Chrome, Edge, Safari and Firefox on computers. Where a browser lacks them, the tool says so when you drop a video.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. Your browser reads, draws on and writes it, and nothing leaves your device.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Add text',
    intent: 'edit',
    relevance: 30,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
