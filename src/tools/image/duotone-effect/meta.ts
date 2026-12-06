import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'duotone-effect',
  category: 'image',
  title: 'Duotone Effect',
  description:
    'Turn a picture into two colours: one for the shadows, one for the highlights, blended smoothly between.',
  intro:
    'A duotone replaces every pixel with a mix of just two colours, chosen by how bright that pixel is. The darkest parts take the shadow colour, the brightest take the highlight colour and everything else falls on the straight blend between them.\n\nDeep navy with pink, or black with a bright yellow, gives the bold poster style used on album covers and campaign banners. Pick both colours, watch the preview and save the full-size result.',
  keywords: [
    'two tone',
    'gradient map',
    'two colour',
    'poster',
    'spotify style',
    'colour overlay',
    'graphic',
  ],
  faq: [
    {
      q: 'How is brightness measured?',
      a: 'With the Rec. 709 weights used for screens: green counts most, then red, then blue. A pure green pixel therefore lands much closer to the highlight colour than a pure blue one.',
    },
    {
      q: 'Can I swap the colours to get a negative look?',
      a: 'Yes. Set a light shadow colour and a dark highlight colour and the picture comes out inverted in those two colours.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Duotone',
    intent: 'edit',
    relevance: 15,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'duotone' } },
});
