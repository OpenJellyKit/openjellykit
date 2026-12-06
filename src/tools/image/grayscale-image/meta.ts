import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'grayscale-image',
  category: 'image',
  title: 'Grayscale Image Converter',
  description:
    'Turn a colour picture into black and white using screen luminance weights, the older Rec. 601 weights, or a channel mix of your own.',
  intro:
    'A good black and white conversion is not a plain average of red, green and blue: our eyes see green as much brighter than blue. The default here weighs the channels with the Rec. 709 coefficients used for screens, so the grey tones match how bright the colours looked.\n\nYou can also choose the older Rec. 601 weights, a plain equal average, or a custom mix in percent, the way a photographer uses a red filter to darken a blue sky. The result is saved at full size as PNG, JPEG or WebP.',
  keywords: [
    'black and white',
    'monochrome',
    'desaturate',
    'b&w',
    'greyscale',
    'remove colour',
    'channel mixer',
    'luminance',
  ],
  faq: [
    {
      q: 'Which mix should I use?',
      a: 'Rec. 709 suits most photos and screenshots. For a dramatic sky, try a custom mix with more red and little or no blue: blue areas then turn dark.',
    },
    {
      q: 'What happens if my custom percentages do not add up to 100?',
      a: 'They are used as given. Over 100 in total brightens the picture, under 100 darkens it, and anything past white or black is clipped.',
    },
    {
      q: 'Does the file become a single-channel image?',
      a: 'No. The saved file still has red, green and blue channels, all equal, which every program opens. Transparency is kept in PNG and WebP.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Make black and white',
    intent: 'edit',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'grayscale' } },
});
