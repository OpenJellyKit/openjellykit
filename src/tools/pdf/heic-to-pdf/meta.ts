import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders pdf/images-to-pdf with a 5 mm margin and
 * accepts HEIC/HEIF photos directly, decoding them locally via libheif.
 */
export default defineTool({
  slug: 'heic-to-pdf',
  category: 'pdf',
  title: 'HEIC to PDF Converter',
  description:
    'Combine one or more iPhone HEIC and HEIF photos into a single PDF locally in your browser, upright on A4 or custom pages, with zero uploads.',
  intro:
    'Turn iPhone snaps of receipts, whiteboards, contracts or travel documents into one tidy PDF without converting them to JPEG first. Drop one or dozens of HEIC or HEIF files, arrange the page order with the arrows, choose paper size and margins, and build the document in one click.\n\nEvery photo is unpacked locally with a self-hosted libheif WebAssembly decoder—so portrait shots stay upright and private documents never touch a server. Pages default to A4 with a 5 mm border, or switch to Letter, Legal or pages sized to each photo.',
  keywords: [
    'heif to pdf',
    'iphone photos to pdf',
    'combine heic into pdf',
    'convert heic to pdf',
    'apple photo pdf',
    'heic receipts to pdf',
    'offline heic pdf',
    'batch heic to pdf',
  ],
  related: [
    'pdf/images-to-pdf',
    'image/heic-to-jpg',
    'image/heic-to-png',
    'pdf/jpg-to-pdf',
    'pdf/merge-pdf',
    'pdf/compress-pdf',
  ],
  faq: [
    {
      q: 'How are HEIC photos placed inside a PDF?',
      a: 'PDF readers cannot display raw HEVC image streams directly, so each HEIC photo is decoded locally on your device with libheif (with rotation applied) and embedded as a high-quality JPEG inside the finished PDF.',
    },
    {
      q: 'Can I put multiple HEIC photos on the same PDF page?',
      a: 'Yes. Change Images per page from 1 to 2, 4, 6 or 9 to lay out contact sheets, multi-receipt pages or photo grids automatically.',
    },
    {
      q: 'Do HEIC photos work in Chrome and Firefox as well as Safari?',
      a: 'Yes. A self-hosted libheif WebAssembly decoder runs locally in any browser that lacks built-in HEIC decoding (about 1.5 MB on first use, then cached for offline work).',
    },
    {
      q: 'Is my iPhone GPS location copied into the PDF?',
      a: 'No. Because HEIC images are decoded to raw pixels and re-encoded before embedding, camera EXIF tags such as GPS coordinates and device metadata are left out of the PDF.',
    },
  ],
  accepts: {
    kinds: ['image/heic'],
    minFiles: 1,
    action: 'Convert to PDF',
    intent: 'convert',
    relevance: 74,
    bestFor: ['image/heic'],
    prefersMany: true,
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/images-to-pdf', values: { margin: 5 } },
});
