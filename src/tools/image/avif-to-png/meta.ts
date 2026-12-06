import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'avif-to-png',
  category: 'image',
  title: 'AVIF to PNG Converter',
  description:
    'Decode AVIF images into lossless PNG files that keep their transparency, singly or in batches, for programs that cannot open AVIF.',
  intro:
    'When an AVIF has to go into a design tool, a document or a workflow that only takes PNG, convert it here. PNG is lossless, so the picture you get is exactly what your browser decoded from the AVIF, with transparent areas left transparent.\n\nExpect the PNG to be several times larger than the AVIF: AVIF compresses far harder, and PNG keeps every pixel as it is.',
  keywords: ['avif converter', 'avif to png transparent', 'convert avif', 'lossless', 'open avif'],
  faq: [
    {
      q: 'Why is the PNG so much bigger than the AVIF?',
      a: 'AVIF is a lossy format built for small files. PNG stores every pixel without loss, so the same picture takes more space. Use JPEG instead if size matters more than exactness.',
    },
    {
      q: 'Which browsers can read AVIF?',
      a: 'Chrome and Edge 85 and later, Firefox 93 and later, and Safari 16.4 and later. In an older browser the tool tells you it cannot open the file.',
    },
  ],
  accepts: {
    kinds: ['image/avif'],
    action: 'Convert to PNG',
    intent: 'convert',
    relevance: 60,
    bestFor: ['image/avif'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/image-converter', values: { format: 'png' } },
});
