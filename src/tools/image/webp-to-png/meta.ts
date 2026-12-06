import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'webp-to-png',
  category: 'image',
  title: 'WebP to PNG Converter',
  description:
    'Turn WebP images into lossless PNG files with transparency intact, one file or a batch, for editors and documents that reject WebP.',
  intro:
    'PNG opens in practically every program, so it is the safe choice when a WebP will not load in your editor or document. Each WebP is decoded in your browser and written as a PNG with every pixel and any transparency kept as decoded.\n\nThe PNG is usually larger than the WebP, because PNG stores the pixels without lossy compression.',
  keywords: ['webp to png transparent', 'open webp', 'webp converter', 'convert webp', 'lossless'],
  faq: [
    {
      q: 'Will the PNG look exactly like the WebP?',
      a: 'Yes. PNG is lossless, so it holds the picture exactly as your browser decoded it, transparency included.',
    },
    {
      q: 'Can I convert an animated WebP?',
      a: 'Only its first frame becomes a PNG. Animated files are marked as such in the list before you convert.',
    },
  ],
  accepts: {
    kinds: ['image/webp'],
    action: 'Convert to PNG',
    intent: 'convert',
    relevance: 65,
    bestFor: ['image/webp'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/image-converter', values: { format: 'png' } },
});
