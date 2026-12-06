import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-logo-to-image',
  category: 'image',
  title: 'Add Logo to Image',
  description:
    'Put your logo in the bottom-right corner of one photo or a whole set, at the same relative size on each, and download them together.',
  intro:
    "Brand product shots, event photos or property pictures before they go out. Choose your logo once, add the photos, and each one gets the logo in its bottom-right corner, at 90 percent opacity, so it reads as solid while a tenth of the photo shows through.\n\nThe logo is sized as a share of each photo's width, 15 percent to begin with, so it looks the same on a portrait shot and a wide landscape whatever their resolution. Any of nine positions, the margin, the angle and the opacity can be changed, and every finished photo downloads alone or with the rest in one ZIP.",
  keywords: [
    'brand photos',
    'logo on picture',
    'stamp logo on photos',
    'business logo overlay',
    'corner logo',
    'product photo branding',
    'batch logo',
  ],
  faq: [
    {
      q: 'What kind of logo file works best?',
      a: 'A PNG with a transparent background, so only the mark is placed and not a white box around it. It is drawn at 15 percent of each photo’s width, so for photos 4000 pixels wide a logo of 600 pixels or more stays sharp. Files up to 20 MB are accepted.',
    },
    {
      q: 'Why is the logo slightly see-through?',
      a: 'At 90 percent opacity it reads as solid while blending a little into the photo, which looks less pasted on. Set Opacity to 100 for a fully solid logo, or lower it for a discreet mark.',
    },
    {
      q: 'Will a dark logo show on a dark photo?',
      a: 'Not well, and the page cannot tell. If your photos are dark, use a light or outlined version of your logo, or move it to a corner where the photos are lighter.',
    },
    {
      q: 'Are my photos or my logo uploaded?',
      a: 'No. The logo is drawn onto each photo in this browser tab, and the results are made on your device.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Add logo',
    intent: 'edit',
    relevance: 50,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'image/image-watermark',
    values: { stamp: 'logo', placement: 'bottom-right', opacity: 90, size: 15 },
  },
});
