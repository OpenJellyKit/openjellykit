import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sepia-filter',
  category: 'image',
  title: 'Sepia Filter',
  description:
    'Give photos a warm brown, old-print look with a sepia tone you can apply fully or blend partly with the original colours.',
  intro:
    'Make a portrait look like an early twentieth-century print, warm up a cold landscape, or give a set of pictures a common vintage tone. The filter uses the same sepia colour matrix as the CSS sepia() filter in web browsers, so the result matches what a web page would show.\n\nAt 100% the picture is fully toned; lower values blend the tone with the original colours for a subtler warmth. Drop in one image or many; each keeps its format where your browser can write it.',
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
  flags: { needsWorker: true },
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
      a: 'Each file can be up to 200 MB and up to 40 megapixels (about 7,700 × 5,200), or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. Larger pictures are refused with a message before any work starts.',
    },
    {
      q: 'Are my images uploaded?',
      a: 'No. The image is decoded, changed and saved by your browser, in a background worker on your own device. Nothing is sent anywhere, and closing the tab discards it.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Sepia',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
