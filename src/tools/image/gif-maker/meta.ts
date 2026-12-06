import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gif-maker',
  category: 'image',
  title: 'GIF Maker',
  description:
    'Turn a series of images into an animated GIF, with frame timing, loop count, size, colors and dithering of your choice.',
  intro:
    'Drop in two or more pictures, drag them into order, and get an animated GIF: a slideshow of photos, a few screenshots showing a step-by-step change, or frames of a drawn animation. Set how long each frame shows, either one time for all or a list of times for individual frames, and how many times it plays.\n\nGIFs hold at most 256 colors per frame, so the tool picks the best palette for each frame or one shared palette for the whole animation, and can dither to smooth gradients. Fewer colors and a smaller size make a smaller file. Every frame is encoded in your browser, in the background.',
  keywords: [
    'animated gif',
    'gif animation',
    'images to gif',
    'slideshow',
    'make a gif',
    'frames to gif',
    'loop',
    'dithering',
    'flipbook',
  ],
  related: [
    'image/sprite-sheet-generator',
    'image/image-resizer',
    'image/gif-to-png',
    'image/image-compressor',
    'image/image-converter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The GIF takes the shape of the first image, scaled down so its longest side is at most the size you choose. Each other image is fitted inside that frame, cropped to fill it, or stretched, over the background color.',
    'For each frame the colors are reduced to at most the number you choose (256 at most, the GIF limit), either with a palette made for that frame or one palette shared by all frames, which avoids colors shifting between frames.',
    'Dithering mixes palette colors in small patterns so gradients and photos do not show bands. The frames are then compressed and written with their times and the play count.',
  ],
  faq: [
    {
      q: 'Why are some frame times not allowed?',
      a: 'GIFs store times in hundredths of a second, so times round to 10 ms. Most browsers show any frame shorter than 20 ms for 100 ms instead, so the shortest time accepted is 20 ms.',
    },
    {
      q: 'What happens to transparent images?',
      a: 'Transparent areas are filled with the background color you choose. The GIFs this tool makes are fully opaque.',
    },
    {
      q: 'How do I make the file smaller?',
      a: 'Use a smaller longest side, fewer colors, ordered dithering or none, and a shared palette. Photos with many colors make the largest GIFs; for those a video format is usually far smaller.',
    },
    {
      q: 'How many images can I use?',
      a: 'Up to 300 images of 50 MB each. Frames are held in memory until they are encoded, so a long animation at a large size may be refused with a request to make it smaller.',
    },
    {
      q: 'What about animated images I put in?',
      a: 'Only the first frame of an animated GIF, WebP or PNG is used, as one frame of the new GIF.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Make a GIF',
    intent: 'create',
    relevance: 45,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/gif'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, maxFiles: 300, maxTotalBytes: 1024 * 1024 * 1024 },
});
