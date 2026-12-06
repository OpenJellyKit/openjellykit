import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-combiner',
  category: 'image',
  title: 'Image Combiner',
  description:
    'Join several images into one: side by side, top to bottom or in a grid, with spacing, alignment and a background colour.',
  intro:
    'Put a before and after next to each other, build a grid of product shots, or stack a few screenshots into one picture to share. Add the images, put them in order, choose a layout and download a single PNG, JPEG or WebP.\n\nPictures of different sizes can keep their own size and be aligned, or be scaled to match the smallest or largest. Spacing, an outer margin and the background colour (or transparency for PNG and WebP) are yours to set.',
  keywords: [
    'join pictures',
    'merge photos',
    'collage',
    'photo grid',
    'side by side',
    'put two pictures together',
    'append images',
    'stitch',
    'stack images',
  ],
  related: [
    'image/stitch-images-horizontal',
    'image/stitch-screenshots-vertical',
    'image/contact-sheet',
    'image/image-splitter',
    'image/image-resizer',
  ],
  howItWorks: [
    'Each image is decoded by your browser the right way up, applying any rotation a phone camera stored.',
    'The layout works out a position for every picture in whole pixels, scaling only when you ask sizes to match.',
    'The pictures are drawn one at a time onto a single canvas, so only one is held in memory at once, and the canvas is saved in the format you chose.',
  ],
  faq: [
    {
      q: 'How large can the combined image be?',
      a: 'Up to 16,384 pixels on a side and about 100 megapixels in all, or about 16.7 megapixels on iPhones and iPads, whose browsers cannot draw larger canvases. A layout past that is refused with its size, so you can choose fewer images, a smaller match or a grid instead.',
    },
    {
      q: 'Does combining reduce the quality of my photos?',
      a: 'Not when sizes are kept: each picture is copied pixel for pixel and PNG saves without loss. Matching sizes resamples the pictures that change, and JPEG or WebP compress the result at the quality you choose.',
    },
    {
      q: 'What happens to animated GIFs?',
      a: 'Only their first frame is used. Animated files are marked in the list before you combine.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Combine',
    intent: 'organize',
    relevance: 50,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: {
    maxInputBytes: 100 * 1024 * 1024,
    maxFiles: 100,
    maxTotalBytes: 1024 * 1024 * 1024,
    warnBytes: 40 * 1024 * 1024,
  },
});
