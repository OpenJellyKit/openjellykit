import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'jpg-to-webp',
  category: 'image',
  title: 'JPG to WebP Converter',
  description:
    'Convert JPEG photos to smaller WebP files with a quality slider and see the size saved on each one, using your browser’s own encoder.',
  intro:
    'WebP usually stores a photo in noticeably less space than JPEG at similar visual quality, which makes pages load faster. Drop in your JPEGs, pick a quality, and the list shows each file’s size before and after so you can judge the saving.\n\nSaving WebP uses your browser’s own encoder. Chrome, Edge and Firefox have one; Safari does not, and the tool says so instead of producing a mislabelled file.',
  keywords: [
    'jpeg to webp',
    'webp converter',
    'smaller images',
    'web optimisation',
    'page speed',
    'compress photos',
  ],
  faq: [
    {
      q: 'Why does Safari say it cannot save WebP?',
      a: 'Safari can show WebP images but cannot write them from a canvas, which is how this tool encodes. Use Chrome, Edge or Firefox for this conversion.',
    },
    {
      q: 'What quality should I choose?',
      a: 'Around 75 to 85 suits most photos. Watch the size column: if a WebP comes out larger than its JPEG, lower the quality or keep the original.',
    },
  ],
  accepts: {
    kinds: ['image/jpeg'],
    action: 'Convert to WebP',
    intent: 'convert',
    relevance: 65,
    bestFor: ['image/jpeg'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/webp'] },
  preset: { of: 'image/image-converter', values: { format: 'webp', quality: 80 } },
});
