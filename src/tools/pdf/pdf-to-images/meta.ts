import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-to-images',
  category: 'pdf',
  title: 'PDF to Images',
  description:
    'Convert every page of a PDF into a PNG or JPG image at the resolution you choose, from screen size for sharing to 300 DPI for print.',
  intro:
    'Turn the pages of a PDF into pictures you can drop into a slide deck, a chat or a web page. Each page becomes its own image, numbered in order, as a crisp PNG or a smaller JPG.\n\nChoose screen resolution for quick sharing or 300 DPI for print. The PDF is rendered on your device by the same engine Firefox uses to display PDFs, so the file is never uploaded.',
  keywords: [
    'pdf to png',
    'pdf to jpg',
    'pdf to jpeg',
    'pdf to image',
    'convert pdf',
    'rasterize pdf',
    'export pages',
    'pdf pages as pictures',
    'screenshot pdf',
    'document',
  ],
  related: ['pdf/split-pdf', 'pdf/merge-pdf', 'image/image-compressor', 'image/image-to-text'],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The PDF is parsed by pdf.js running in a background worker, with its fonts and decoders served from this site.',
    'Each page is drawn onto a canvas at the chosen resolution. A PDF point is 1/72 inch, so 144 DPI doubles the pixel dimensions and 300 DPI roughly quadruples them.',
    'The canvas is saved as PNG or JPG. Several pages download together as a zip, in page order.',
  ],
  faq: [
    {
      q: 'Which resolution should I pick?',
      a: '144 DPI is sharp on any screen. Choose 300 DPI when the images will be printed or zoomed into. 72 DPI gives small files that match the size shown at 100% in a PDF reader.',
    },
    {
      q: 'PNG or JPG?',
      a: 'PNG keeps text and line art perfectly sharp. JPG is much smaller for pages that are mostly photographs or scans, at the cost of slight softness around text.',
    },
    {
      q: 'Why do very large pages fail at 300 DPI?',
      a: 'Browsers limit how big a single drawing surface can be. A poster-sized page at 300 DPI can exceed that limit, so pick a lower resolution for oversized pages.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Convert to images',
    intent: 'convert',
    relevance: 70,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['image/png', 'image/jpeg'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 150 * 1024 * 1024 },
});
