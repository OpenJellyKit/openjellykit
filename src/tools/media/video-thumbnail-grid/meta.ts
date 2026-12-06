import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'video-thumbnail-grid',
  category: 'media',
  title: 'Video Thumbnail Grid',
  description:
    'Make a contact sheet of a video: one image with evenly spaced frames in a grid, their times, and the file’s details.',
  intro:
    'See a whole video at a glance. This tool takes frames at even steps from start to end and lays them out in a grid on one image, with the time of each frame underneath and the file name, length, picture size and file size across the top. Use it to review footage, pick a scene, catalogue a folder of clips, or show what a recording contains without sending the video itself.\n\nChoose how many pictures, how many columns and how wide each one is. The frames come from your browser’s own video player, so the file never leaves your device.',
  keywords: [
    'contact sheet',
    'video thumbnails',
    'storyboard',
    'video preview image',
    'screen caps',
    'scene overview',
    'video summary',
    'frame grid',
    'mosaic',
  ],
  related: [
    'media/video-frame-extractor',
    'media/video-to-gif',
    'media/video-metadata',
    'media/trim-video',
    'image/sprite-sheet-generator',
  ],
  howItWorks: [
    'The video is opened in a hidden, muted player in this page, which reports its length and picture size.',
    'The length is split into equal parts and the frame in the middle of each is taken, skipping the usual black first frame and fade at the end.',
    'Each frame is drawn into its place on one canvas with its time beneath it, and the canvas is saved as a JPEG or PNG.',
  ],
  faq: [
    {
      q: 'Which video formats work?',
      a: 'Whatever your browser can play. MP4 (H.264) and WebM work in every current browser. HEVC, AV1, MKV and AVI depend on the browser and the system; if one browser cannot open a file, another may.',
    },
    {
      q: 'How large can the sheet be?',
      a: 'Up to 100 pictures in up to 10 columns. On iPhone and iPad the whole image must stay under about 16.7 megapixels, so very large sheets are refused there with a message; choose a smaller picture width.',
    },
    {
      q: 'Why are the times not round numbers?',
      a: 'Frames are taken from the middle of equal parts of the video, so 4 pictures of a 60-second clip are taken at 7.5, 22.5, 37.5 and 52.5 seconds. Labels round to the second, or to tenths when the pictures are close together.',
    },
    {
      q: 'Is the video uploaded?',
      a: 'No. It is played by your browser from your own device. Large files are not copied into memory either; the player reads only the parts it needs.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Make a thumbnail grid',
    intent: 'create',
    relevance: 30,
  },
  produces: { kinds: ['image/jpeg', 'image/png'] },
  limits: { maxInputBytes: 4 * 1024 * 1024 * 1024 },
});
