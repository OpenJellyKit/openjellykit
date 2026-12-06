import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'png-to-webp',
  category: 'image',
  title: 'PNG to WebP Converter',
  description:
    'Convert PNG graphics to WebP with transparency kept, usually at a much smaller size, in batches, with each file’s size before and after.',
  intro:
    'WebP keeps an alpha channel, so logos, icons and cut-out product shots stay transparent while the file usually shrinks well below the PNG. Choose a quality and compare the sizes listed beside each file after converting.\n\nThe browser’s built-in encoder writes lossy WebP. At quality 100 the difference from the PNG is very hard to see, but the pixels are not guaranteed identical. Safari cannot write WebP at all, and the tool tells you so.',
  keywords: [
    'png to webp transparent',
    'webp converter',
    'convert png',
    'smaller png',
    'alpha channel',
    'web images',
  ],
  faq: [
    {
      q: 'Is the WebP lossless?',
      a: 'Not guaranteed. The browser encoder used here makes lossy WebP; at quality 100 it is visually very close to the PNG. Keep the PNG where every pixel must stay exact.',
    },
    {
      q: 'Does transparency survive?',
      a: 'Yes. WebP stores transparency, including soft edges, so no background colour is added.',
    },
    {
      q: 'Which browsers can do this conversion?',
      a: 'Chrome, Edge and Firefox. Safari cannot write WebP from a canvas, so there the tool explains that instead of saving a file.',
    },
  ],
  accepts: {
    kinds: ['image/png'],
    action: 'Convert to WebP',
    intent: 'convert',
    relevance: 60,
    bestFor: ['image/png'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/webp'] },
  preset: { of: 'image/image-converter', values: { format: 'webp', quality: 90 } },
});
