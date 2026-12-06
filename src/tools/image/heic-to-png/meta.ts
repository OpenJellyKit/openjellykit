import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'heic-to-png',
  category: 'image',
  title: 'HEIC to PNG Converter',
  description:
    'Turn iPhone HEIC and HEIF photos into lossless PNG images right in your browser, keeping full pixel detail and upright orientation.',
  intro:
    'When you plan to edit, annotate or composite an iPhone photo, re-encoding it to JPEG adds a second round of lossy compression. Converting HEIC directly to PNG avoids generation loss, preserves sharp edges and keeps any alpha transparency intact.\n\nEach HEIC or HEIF file is unpacked locally in your browser using a self-hosted libheif WebAssembly engine—no cloud uploads, no file limits beyond your device memory, and full batch ZIP downloads for folders of shots.',
  keywords: [
    'heif to png',
    'iphone photo to png',
    'lossless heic converter',
    'convert heic to png',
    'apple heic png',
    'heic transparent png',
    'batch heic png',
  ],
  related: [
    'image/heic-to-jpg',
    'image/heic-to-webp',
    'pdf/heic-to-pdf',
    'image/image-converter',
    'image/image-resizer',
    'image/image-compressor',
  ],
  faq: [
    {
      q: 'Why is the PNG file larger than the original HEIC?',
      a: 'HEIC uses modern video-grade HEVC compression, while PNG stores every pixel losslessly without throwing away fine detail. That makes PNG much larger for camera photos, which is ideal for editing or graphics work; pick HEIC to JPG or HEIC to WebP when small file size matters more.',
    },
    {
      q: 'Does converting HEIC to PNG preserve transparency?',
      a: 'Yes. If a HEIC or HEIF file includes an auxiliary alpha plane, the local decoder outputs full RGBA pixels and PNG saves the transparency untouched.',
    },
    {
      q: 'Does this work offline after the first conversion?',
      a: 'Yes. The first HEIC file fetches the self-hosted libheif WebAssembly decoder (about 1.5 MB) and caches it in your browser, so later visits work without a connection.',
    },
  ],
  accepts: {
    kinds: ['image/heic'],
    action: 'Convert to PNG',
    intent: 'convert',
    relevance: 72,
    bestFor: ['image/heic'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/image-converter', values: { format: 'png' } },
});
