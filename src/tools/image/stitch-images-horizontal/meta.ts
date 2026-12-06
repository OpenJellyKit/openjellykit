import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'stitch-images-horizontal',
  category: 'image',
  title: 'Stitch Images Side by Side',
  description:
    'Place two or more images left to right in one strip, scaled to the same height so their edges line up.',
  intro:
    'Show a before and after, a front and back, or a row of options as one picture. Add the images in the order you want them read, and they are joined left to right into a single strip.\n\nThis page starts with every image scaled to the height of the shortest one, so the strip has straight top and bottom edges and nothing is enlarged. Switch to keeping original sizes and choose top, middle or bottom alignment if you prefer, and add spacing or a margin in any colour.',
  keywords: [
    'side by side photos',
    'join images horizontally',
    'before and after picture',
    'combine two photos',
    'horizontal collage',
    'panorama join',
    'photo strip',
  ],
  faq: [
    {
      q: 'Why are some of my images smaller in the strip?',
      a: 'They were taller than the shortest image, and this page starts by scaling every image to that height so the strip lines up. Choose "Keep original sizes" or "Match the largest" under Sizes to change it.',
    },
    {
      q: 'How wide can the strip be?',
      a: 'Up to 16,384 pixels, and about 100 megapixels in all (about 16.7 on iPhones and iPads). A wider strip is refused with its size; matching the smallest height or using fewer images keeps it within reach.',
    },
    {
      q: 'Can I change the order after adding the images?',
      a: 'Yes. Move them up or down in the list before stitching; the first in the list ends up on the left.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Stitch side by side',
    intent: 'organize',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-combiner', values: { layout: 'horizontal', match: 'smallest' } },
});
