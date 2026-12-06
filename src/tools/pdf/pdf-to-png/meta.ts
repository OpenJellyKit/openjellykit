import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-to-png',
  category: 'pdf',
  title: 'PDF to PNG',
  description:
    'Turn every page of a PDF into a lossless PNG image at 72, 144 or 300 DPI, with text and lines kept sharp.',
  intro:
    'PNG stores every pixel exactly, so lettering, diagrams, charts and thin rules come out as crisp as the renderer drew them, with none of the blur JPG adds around edges. That makes it the right choice for pages you will crop, annotate, paste into documentation or zoom into later.\n\nPick the resolution, convert, and download one PNG per page, or a zip when there are several. Nothing is uploaded: pdf.js draws each page in your browser.',
  keywords: [
    'pdf to png converter',
    'lossless pdf image',
    'pdf page as png',
    'pdf diagram to image',
    'high resolution pdf image',
    'pdf for documentation',
  ],
  faq: [
    {
      q: 'Why are the PNG files larger than JPGs would be?',
      a: 'Lossless means nothing is thrown away. Pages of text and line art still compress well, but scanned or photographic pages can produce large PNGs. For those, JPG at a quality of about 85 is usually the better trade.',
    },
    {
      q: 'Is the background transparent?',
      a: 'No. Each page is drawn on a white background first, which matches how it looks in a PDF reader and keeps the image readable on dark backgrounds.',
    },
    {
      q: 'How large will each image be in pixels?',
      a: 'A PDF measures pages in points, 72 to the inch. At 144 DPI an A4 page becomes 1190 × 1683 pixels; at 300 DPI, 2480 × 3507. Very large pages may be refused at 300 DPI because browsers cap drawing surfaces.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Convert to PNG',
    intent: 'convert',
    relevance: 60,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'pdf/pdf-to-images', values: { format: 'png' } },
});
