import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gamma-correction',
  category: 'image',
  title: 'Gamma Correction',
  description:
    'Brighten or darken the mid-tones of a picture with a gamma curve, without clipping shadows or highlights.',
  intro:
    'Brightness sliders shift every tone and soon turn highlights to flat white. A gamma curve bends the tones instead: pure black and pure white stay exactly where they are and the mid-tones move, so an underexposed photo opens up without losing its sky.\n\nA gamma above 1 lifts the mid-tones and below 1 deepens them. Each channel is mapped with out = 255 × (in / 255)^(1 / gamma), so 2.2 brings a middle grey of 128 up to 186.',
  keywords: [
    'midtones',
    'brighten',
    'darken',
    'underexposed',
    'exposure',
    'tone curve',
    'levels',
    'dark photo',
  ],
  faq: [
    {
      q: 'Which way does the slider go?',
      a: 'Above 1 makes the picture lighter in the middle, below 1 darker, and 1 leaves it unchanged. Some programs use the opposite convention; here the value is the exponent’s inverse, as in most photo editors.',
    },
    {
      q: 'Will it clip my highlights?',
      a: 'No. The curve always maps 0 to 0 and 255 to 255 and never crosses itself, so no detail is pushed past black or white.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Adjust gamma',
    intent: 'edit',
    relevance: 15,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'gamma' } },
});
