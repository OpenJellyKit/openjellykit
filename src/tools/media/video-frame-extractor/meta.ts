import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'video-frame-extractor',
  category: 'media',
  title: 'Video Frame Extractor',
  description:
    'Save a still from any moment of a video, or frames every few seconds, as PNG, JPEG or WebP images, singly or in a ZIP.',
  intro:
    'Grab the perfect still from a video. Drag the position slider or step a frame or a second at a time, check the exact frame in the preview, and save it at full size. Or take frames every so many seconds, or a set number spread evenly across the video or part of it, and download them together in one ZIP.\n\nEach file is named with the time it was taken from, so they sort in order. Frames come from your browser’s own video player and are saved as PNG (lossless), JPEG or WebP; the video never leaves your device.',
  keywords: [
    'video to image',
    'video to jpg',
    'video to png',
    'screenshot from video',
    'still from video',
    'frame grabber',
    'capture frame',
    'video snapshot',
    'extract frames',
    'mp4 to jpg',
  ],
  related: [
    'media/video-thumbnail-grid',
    'media/video-to-gif',
    'media/gif-frame-extractor',
    'image/image-compressor',
    'image/image-resizer',
    'media/trim-video',
  ],
  howItWorks: [
    'The video opens in a hidden, muted player in this page. For each frame it is sought to that time, and the picture is drawn once the player reports that frame is on show.',
    'Every N seconds starts at the beginning of the part you chose; evenly spaced includes its first and last moments. The very end is kept one frame short, as a seek to the exact end shows nothing in most browsers.',
    'Each frame is encoded straight away as PNG, JPEG or WebP at the size chosen, and several frames are packed into one ZIP.',
  ],
  faq: [
    {
      q: 'How do I land on an exact frame?',
      a: 'Use the frame buttons beside the slider, which step 1/30 of a second, or type the time in seconds with up to three decimals. The preview shows the frame that will be saved.',
    },
    {
      q: 'Are the frames full quality?',
      a: 'They are the decoded video frames at the video’s own size, or half or a quarter of it if you choose. PNG keeps them exactly; JPEG and WebP are smaller at the quality you set.',
    },
    {
      q: 'How many frames can I take at once?',
      a: 'Up to 300 per run, and fewer for very large videos: everything saved is held in memory until you download it. Take a long video in parts, or at half size.',
    },
    {
      q: 'Why can I not save WebP?',
      a: 'Safari cannot write WebP images from a page, so the tool says so and asks for PNG or JPEG, which every browser writes.',
    },
    {
      q: 'Which videos work?',
      a: 'Whatever your browser can play. MP4 (H.264) and WebM work in every current browser; HEVC, MKV and AVI depend on the browser and the system. If one browser cannot open a file, another may.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Save frames',
    intent: 'extract',
    relevance: 50,
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp', 'application/zip'] },
  limits: { maxInputBytes: 4 * 1024 * 1024 * 1024 },
});
