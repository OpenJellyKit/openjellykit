import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'bmp-to-png',
  category: 'image',
  title: 'BMP to PNG Converter',
  description:
    'Shrink uncompressed BMP bitmaps into PNG files with exactly the same pixels, many files at once, with the size before and after for each.',
  intro:
    'BMP files store every pixel uncompressed, so even a small screenshot can take megabytes. PNG keeps the same pixels with lossless compression, usually at a fraction of the size, and opens everywhere a BMP does and more.\n\nDrop in your bitmaps, convert, and compare the before and after sizes listed beside each file.',
  keywords: [
    'bitmap',
    'bmp converter',
    'convert bmp',
    'windows bitmap',
    'lossless',
    'compress bmp',
  ],
  faq: [
    {
      q: 'Do I lose any quality going from BMP to PNG?',
      a: 'No. PNG is lossless: the colours of every pixel are kept. Only the file size changes.',
    },
    {
      q: 'Are all BMP variants supported?',
      a: 'The common 1, 4, 8, 24 and 32-bit Windows bitmaps open in every current browser. A rare variant your browser cannot read is reported as damaged or unreadable rather than converted wrongly.',
    },
  ],
  accepts: {
    kinds: ['image/bmp'],
    action: 'Convert to PNG',
    intent: 'convert',
    relevance: 70,
    bestFor: ['image/bmp'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/image-converter', values: { format: 'png' } },
});
