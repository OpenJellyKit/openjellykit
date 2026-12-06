import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'rounded-corners',
  category: 'image',
  title: 'Rounded Corners',
  description:
    'Round the corners of one image or a whole batch by a set radius and save them with transparent corners as PNG or WebP.',
  intro:
    'Soft corners make screenshots, product shots and app icons look finished on a slide, a web page or a store listing. Set the radius as a share of each picture’s shorter side, so a batch of different sizes looks alike, or as a fixed number of pixels, and drop as many images as you like.\n\nThe corners outside the curve become transparent, with smooth antialiased edges, and the image keeps its full size. Results are saved as PNG, which is lossless, or as smaller WebP, and several files come back together in one zip.',
  keywords: [
    'round corners',
    'corner radius',
    'border radius',
    'rounded edges',
    'soft corners',
    'transparent corners',
    'screenshot',
    'app icon',
    'pill shape',
    'bulk',
  ],
  related: [
    'image/circle-crop',
    'image/batch-image-transform',
    'image/image-cropper',
    'image/image-resizer',
    'image/image-converter',
  ],
  howItWorks: [
    'Each picture is decoded by your browser the right way up, applying the rotation a phone camera stored.',
    'The radius is worked out per picture: a percentage of its shorter side, or the pixels you entered, never more than half the shorter side.',
    'Everything outside a rectangle with those rounded corners is made transparent; the picture inside is not scaled or moved.',
  ],
  faq: [
    {
      q: 'Why not JPEG?',
      a: 'JPEG cannot store transparency, so the rounded corners would be filled with a solid colour. PNG and WebP keep them see-through.',
    },
    {
      q: 'What does 50% do?',
      a: 'The radius becomes half the shorter side: a square turns into a circle and a rectangle into a pill shape with fully rounded ends.',
    },
    {
      q: 'Will a JPEG photo get much bigger as PNG?',
      a: 'Often, because PNG is lossless and photos compress poorly that way. Choose WebP for photos if file size matters.',
    },
    {
      q: 'How many images can I do at once?',
      a: 'Up to 300 files of 200 MB each. Very large photos are refused if your browser cannot draw them; Safari on iPhone and iPad stops at about 16.7 megapixels.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    action: 'Round the corners',
    intent: 'edit',
    relevance: 25,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/png', 'image/webp'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
