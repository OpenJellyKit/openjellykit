import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'heic-to-jpg',
  category: 'image',
  title: 'HEIC to JPG Converter',
  description:
    'Convert iPhone HEIC and HEIF photos to standard JPG files right in your browser, in bulk, with quality control and zero uploads.',
  intro:
    'iPhones and iPads save camera pictures as HEIC by default, which many Windows apps, web upload forms and older editors still refuse to open. Drop one photo or a whole holiday album here to turn them into standard JPEG files that open anywhere.\n\nDecoding runs locally inside this browser tab with a self-hosted libheif WebAssembly decoder, so private photos never leave your device. Rotation and crop tags are applied automatically so portrait shots stay upright, and you can adjust JPEG quality or save an entire batch in one ZIP.',
  keywords: [
    'heic to jpeg',
    'heif to jpg',
    'iphone photo converter',
    'convert heic',
    'open heic on windows',
    'heic batch converter',
    'apple photo to jpg',
    'offline heic converter',
  ],
  related: [
    'image/heic-to-png',
    'image/heic-to-webp',
    'pdf/heic-to-pdf',
    'image/image-converter',
    'image/image-compressor',
    'image/image-metadata-viewer',
  ],
  faq: [
    {
      q: 'Does HEIC to JPG conversion work in Chrome and Firefox, not just Safari?',
      a: 'Yes. Whenever your browser cannot decode HEIC natively, a self-hosted libheif WebAssembly decoder runs in a background worker on your device. It downloads once (about 1.5 MB) and is cached for offline use afterwards.',
    },
    {
      q: 'Are my iPhone photos uploaded to a server?',
      a: 'Never. Both HEIC decoding and JPEG encoding happen inside your browser tab. Once the decoder has run once, you can even disconnect from the internet and keep converting.',
    },
    {
      q: 'Will sideways portrait photos stay the right way up?',
      a: 'Yes. The decoder applies the HEIF rotation, mirroring and clean-aperture crop boxes before writing the JPEG, so every photo comes out upright without relying on EXIF orientation tags.',
    },
    {
      q: 'What JPEG quality setting should I pick?',
      a: 'The default of 90 keeps fine photo detail with a modest file size. Drop to 80–85 for smaller email attachments or web uploads, or raise toward 95 when archiving prints.',
    },
  ],
  accepts: {
    kinds: ['image/heic'],
    action: 'Convert to JPG',
    intent: 'convert',
    relevance: 85,
    bestFor: ['image/heic'],
  },
  produces: { kinds: ['image/jpeg'] },
  preset: { of: 'image/image-converter', values: { format: 'jpeg', quality: 90 } },
});
