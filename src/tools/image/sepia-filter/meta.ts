import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sepia-filter',
  category: 'image',
  title: 'Sepia Filter',
  description:
    'Give photos a warm brown, old-print look with a sepia tone you can apply fully or blend partly with the original colours.',
  intro:
    'Make a portrait look like an early twentieth-century print, warm up a cold landscape, or give a picture a vintage tone to match a set. The filter uses the same sepia colour matrix as the CSS sepia() filter in web browsers, so the result matches what a web page would show.\n\nAt 100% the picture is fully toned; lower values blend the tone with the original colours for a subtler warmth. The preview follows the slider as you move it, and the result saves as PNG, JPEG or WebP.',
  keywords: [
    'vintage photo',
    'old photo effect',
    'antique',
    'brown tone',
    'retro filter',
    'warm tone',
    'aged picture',
    'toning',
  ],
  related: [
    'image/grayscale-image',
    'image/duotone-effect',
    'image/colorize-image',
    'image/film-grain',
    'image/vignette-effect',
    'image/image-effects',
  ],
  howItWorks: [
    "Each pixel's red, green and blue values are mixed by the sepia matrix of the W3C Filter Effects specification, the one behind CSS sepia().",
    'The intensity blends that matrix with no change at all: 50% gives each channel halfway between its original and its fully toned value.',
    'Bright areas clip to a creamy white; transparency is kept.',
  ],
  faq: [
    {
      q: 'Will it match CSS sepia() exactly?',
      a: 'At the same percentage the arithmetic is the same matrix, so results match to within rounding. Browsers may differ slightly in colour management, so a pixel can be one step apart.',
    },
    {
      q: 'Why do the highlights look yellow-white?',
      a: 'The sepia matrix pushes red and green past the maximum for light colours, so they clip, while blue stays a little lower. That warm white is part of the classic look.',
    },
    {
      q: 'Is there a size limit?',
      a: 'One picture at a time, up to 100 MB and 40 megapixels (about 7,700 × 5,200), or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. A larger picture is refused with a message before any work starts.',
    },
    {
      q: 'Are my images uploaded?',
      a: 'No. The image is decoded, changed and saved by your browser, on your own device. Nothing is sent anywhere, and closing the tab discards it.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Sepia',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'sepia' } },
});
