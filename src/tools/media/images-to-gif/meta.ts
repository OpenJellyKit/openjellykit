import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders image/gif-maker, starting at one second per picture, which suits
 * a slideshow of photos or screenshots better than the host's quicker default.
 */
export default defineTool({
  slug: 'images-to-gif',
  category: 'media',
  title: 'Images to GIF',
  description:
    'Combine photos, screenshots or drawings into one animated GIF that plays them in turn, one second each to start with.',
  intro:
    'Have a handful of pictures you want to share as one moving image? Add them here, put them in the order they should appear, and save a single animated GIF that cycles through them. It starts at one second per picture, a comfortable pace for a slideshow or a before-and-after, and you can give any picture a longer or shorter time.\n\nPictures of different shapes are fitted to the first one, cropped to fill it, or stretched, as you choose. Everything happens in this browser tab; the pictures are never sent anywhere.',
  keywords: [
    'photos to gif',
    'pictures to gif',
    'screenshots to gif',
    'gif slideshow',
    'combine images',
    'animated slideshow',
    'png to gif',
    'jpg to gif',
  ],
  faq: [
    {
      q: 'How do I change the order of the pictures?',
      a: 'Use the move up and move down buttons beside each picture in the list; they work from the keyboard too. The GIF plays the pictures from top to bottom.',
    },
    {
      q: 'Can one picture stay on screen longer than the rest?',
      a: 'Yes. List a time for each picture in milliseconds under frame times, for example 3000, 1000, 1000. Pictures past the end of the list use the time per frame.',
    },
    {
      q: 'Why does my GIF look grainier than the photos?',
      a: 'A GIF frame holds at most 256 colors, so photos are reduced to fit. Dithering hides most of the banding; a shared palette keeps colors steady between frames.',
    },
    {
      q: 'How many pictures can I put in?',
      a: 'Up to 300, each up to 50 MB. A long GIF at a large size may be refused with a request to make it smaller, because every frame is held in memory while it is encoded.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Make a GIF',
    intent: 'create',
    relevance: 40,
    prefersMany: true,
  },
  produces: { kinds: ['image/gif'] },
  preset: { of: 'image/gif-maker', values: { delay: 1000 } },
});
