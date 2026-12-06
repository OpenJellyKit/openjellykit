import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'colorize-image',
  category: 'image',
  title: 'Colorize Image',
  description:
    'Wash a picture in one colour of your choice, keeping its light and shade, with a strength slider to let the original colour show through.',
  intro:
    'Choose a colour and the picture takes it on: the mid-tones become that colour while the darkest shadows stay black and the brightest highlights stay white, so the detail survives. Lower the strength to keep some of the original colour showing through.\n\nUse it to match photos to a brand colour, give a set of images one mood, or make a sepia or cyanotype-style print from any colour you pick.',
  keywords: ['tint', 'single color', 'monotone', 'colour wash', 'brand colour', 'tone', 'cast'],
  faq: [
    {
      q: 'Does this add colour to an old black and white photo?',
      a: 'It tints the whole picture with one colour; it does not guess the natural colours of skin, sky or grass. Realistic colourisation needs a trained model, which this tool does not have.',
    },
    {
      q: 'Why does my colour look lighter or darker in the result?',
      a: 'Your colour appears exactly in the mid-tones. Darker parts of the picture move toward black and lighter parts toward white, so the tint follows the picture’s own light and shade.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Tint',
    intent: 'edit',
    relevance: 15,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'colorize' } },
});
