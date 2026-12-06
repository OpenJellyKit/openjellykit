import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'heic-to-webp',
  category: 'image',
  title: 'HEIC to WebP Converter',
  description:
    'Convert iPhone HEIC and HEIF photos into compact WebP files locally in your browser with quality control, batch zip and no uploads.',
  intro:
    'Publishing iPhone photos on a website, blog or storefront usually means replacing HEIC with a web-native format. WebP keeps file sizes much closer to HEIC than JPEG does while opening in every modern browser and supporting transparency when present.\n\nFiles stay strictly on your machine: a local libheif WebAssembly worker decodes each HEIC upright and hands it straight to your browser’s WebP encoder. Drag in a batch, dial in the quality slider and compare each output size before saving.',
  keywords: [
    'heif to webp',
    'iphone photo to webp',
    'convert heic for web',
    'heic webp converter',
    'apple photo webp',
    'smaller heic output',
    'batch heic to webp',
  ],
  related: [
    'image/heic-to-jpg',
    'image/heic-to-png',
    'pdf/heic-to-pdf',
    'image/image-converter',
    'image/jpg-to-webp',
    'image/web-image-optimizer',
  ],
  faq: [
    {
      q: 'Which browsers can save WebP output?',
      a: 'Chrome, Edge and Firefox encode WebP directly from the canvas. Safari cannot write WebP files, so this page detects that on load and switches to a format Safari can write instead of saving a mislabelled file.',
    },
    {
      q: 'What quality value balances size and clarity for WebP?',
      a: 'Starting at 82 works well for most camera photos—smaller than a comparable JPEG without obvious smoothing. Slide lower toward 70 for thumbnails or higher toward 90 for product photography.',
    },
    {
      q: 'Does converting HEIC to WebP strip phone GPS metadata?',
      a: 'Yes. Decoding pixels and re-encoding to WebP drops EXIF location, camera serials and timestamps, leaving clean web-ready images.',
    },
  ],
  accepts: {
    kinds: ['image/heic'],
    action: 'Convert to WebP',
    intent: 'convert',
    relevance: 68,
    bestFor: ['image/heic'],
  },
  produces: { kinds: ['image/webp'] },
  preset: { of: 'image/image-converter', values: { format: 'webp', quality: 82 } },
});
