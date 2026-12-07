import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pixel-art-effect',
  category: 'image',
  title: 'Pixel Art Effect',
  description:
    'Give any picture a retro pixel-art look by turning it into large square blocks, with an optional limited colour palette.',
  intro:
    'Turn a photo, an avatar or a game screenshot into chunky retro pixel art. The picture is divided into square blocks of the size you choose, each block is filled with its average colour, and the image keeps its original dimensions with hard, unsmoothed block edges.\n\nFor a more authentic 8-bit or 16-bit feel, limit the palette: the tool picks the best few colours for that picture by median cut and repaints every block with the nearest one. Save the result as PNG, which keeps the blocks perfectly crisp.',
  keywords: [
    'pixelate',
    '8-bit',
    '16-bit',
    'retro game',
    'mosaic',
    'blocky',
    'pixel avatar',
    'low resolution',
    'sprite style',
  ],
  related: [
    'image/posterize-image',
    'image/palette-from-image',
    'image/image-resizer',
    'image/halftone-effect',
    'image/image-to-ascii',
    'image/image-effects',
  ],
  howItWorks: [
    'The image is divided into blocks of the chosen size starting at the top-left corner; blocks on the right and bottom edges may be smaller.',
    "Each block's colour is the average of its pixels, weighted by opacity so transparent pixels do not darken it.",
    'With a palette limit, median cut picks that many colours from the block averages and each block takes the nearest one.',
    'Blocks are filled back at full size, with no smoothing. PNG saves their edges exactly; JPEG and WebP soften them a little.',
  ],
  faq: [
    {
      q: 'Will the output be smaller than my picture?',
      a: 'No, it keeps the original width and height, with each block drawn as a solid square. If you want a tiny sprite instead, resize the result down by the block size with nearest-neighbour scaling.',
    },
    {
      q: 'How does the palette option choose colours?',
      a: "It uses median cut: the colours of all blocks are split again and again along the channel where they differ most, until there are as many groups as you asked for. Each group's average becomes a palette colour.",
    },
    {
      q: 'Can I hide faces or number plates with it?',
      a: 'It pixelates the whole image, not a chosen area. Large blocks do make details unreadable, but for redacting part of a picture use a tool that lets you cover that area with a solid box.',
    },
    {
      q: 'Is there a size limit?',
      a: 'One picture at a time, up to 100 MB and 40 megapixels (about 7,700 × 5,200), or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. A larger picture is refused with a message before any work starts.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Pixelate',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'pixelate' } },
});
