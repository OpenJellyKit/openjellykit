import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'video-to-gif',
  category: 'media',
  title: 'Video to GIF',
  description:
    'Turn a few seconds of a video into an animated GIF, choosing the start and end, frame rate, width, colors and dithering.',
  intro:
    'Make a GIF from a clip: a reaction, a product demo, a bug you want to show, a moment from a recording. Scrub through the video to mark where the GIF should start and end, pick a frame rate and width, and see an estimate of the file size before you make it. The finished GIF plays right here, with its real size, ready to download.\n\nGIF is an old format that stores every frame as a picture of at most 256 colors, so it gets large quickly; the estimate warns you when it will. The frames are taken by your browser’s own video player and encoded on your device, in the background.',
  keywords: [
    'mp4 to gif',
    'webm to gif',
    'mov to gif',
    'clip to gif',
    'gif from video',
    'make a gif',
    'reaction gif',
    'screen recording to gif',
    'animated gif',
  ],
  related: [
    'media/gif-frame-extractor',
    'media/video-frame-extractor',
    'media/trim-video',
    'media/images-to-gif',
    'image/gif-maker',
    'media/video-thumbnail-grid',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The video opens in a hidden, muted player in this page. For each frame of the GIF it is sought to that moment, and the picture is drawn at the width you chose once the player shows it.',
    'Frame times follow the frame rate. GIF stores delays in hundredths of a second, so each delay is rounded where the running total lands and the GIF lasts as long as the clip.',
    'In a background worker each frame is reduced to at most the number of colors you chose, dithered if you asked, compressed and written with the play count.',
  ],
  faq: [
    {
      q: 'Why is my GIF so big?',
      a: 'GIF compresses video poorly: every frame is stored as a picture. Each second at 10 fps and 480 px wide can be half a megabyte or more. Shorten the clip, lower the frame rate or width, use fewer colors, a shared palette or less dithering. The estimate updates as you change them.',
    },
    {
      q: 'How long can the GIF be?',
      a: 'Up to 1,000 frames, and only as many as fit in memory at the size chosen: about 300 frames at 480 × 270. A longer clip asks you to shorten it or make it smaller.',
    },
    {
      q: 'Is there sound?',
      a: 'No. GIF has no sound, so the audio is left out.',
    },
    {
      q: 'Which videos work?',
      a: 'Whatever your browser can play. MP4 (H.264) and WebM work in every current browser; HEVC, MKV and AVI depend on the browser and the system. If one browser cannot open a file, another may.',
    },
    {
      q: 'How accurate is the size estimate?',
      a: 'It is a rough guide from the frame count, size, colors and dithering. Busy, noisy footage comes out larger than estimated and flat screen recordings smaller. The real size is shown next to it when the GIF is made.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Make a GIF',
    intent: 'convert',
    relevance: 70,
    boostWhen: ['short'],
  },
  produces: { kinds: ['image/gif'] },
  limits: { maxInputBytes: 4 * 1024 * 1024 * 1024 },
});
