import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'posterize-image',
  category: 'image',
  title: 'Posterize Image',
  description:
    'Cut each colour channel of an image down to a few levels for a flat, screen-printed poster look, from 8 bold colours upwards.',
  intro:
    'Posterizing replaces smooth gradients with a few flat bands of colour, the look of a screen print or a pop-art poster. Choose how many levels each of the red, green and blue channels keeps: 2 gives at most 8 bold colours, 4 gives at most 64, and higher numbers come closer to the original.\n\nThe result is always saved as PNG, which keeps flat colour areas crisp where JPEG would blur their edges and add noise. Transparency is kept.',
  keywords: [
    'poster effect',
    'reduce colours',
    'colour levels',
    'pop art',
    'screen print look',
    'flat colours',
    'banding',
    'cartoon effect',
  ],
  related: [
    'image/pixel-art-effect',
    'image/threshold-image',
    'image/solarize-image',
    'image/duotone-effect',
    'image/image-effects',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    "Each channel's range from 0 to 255 is divided into evenly spaced levels: with 4 levels they are 0, 85, 170 and 255.",
    'Every red, green and blue value is moved to the nearest level, so a channel with n levels yields at most n × n × n colours.',
    'The result is saved as PNG so the flat areas stay exact; transparency is kept.',
  ],
  faq: [
    {
      q: 'How many colours will the result have?',
      a: 'At most the number of levels cubed: 2 levels allow 8 colours, 3 allow 27, 4 allow 64. A picture usually uses fewer, because not every combination appears in it.',
    },
    {
      q: 'Why is the output PNG even when I give it a JPEG?',
      a: 'Posterized pictures are made of flat areas with hard edges, which JPEG compression smears and speckles. PNG keeps them exact. Convert the result afterwards if you need JPEG.',
    },
    {
      q: 'How is this different from reducing to a palette?',
      a: 'Posterizing uses the same fixed, evenly spaced levels for every picture. Palette reduction picks the colours that suit each picture. The pixel art effect has a palette option if that is what you want.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each file can be up to 200 MB and up to 40 megapixels (about 7,700 × 5,200), or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. Larger pictures are refused with a message before any work starts.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Posterize',
    intent: 'edit',
    relevance: 15,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
