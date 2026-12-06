import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'resize-pdf-pages',
  category: 'pdf',
  title: 'Resize PDF Pages',
  description:
    'Put every page of a PDF on A4, Letter, A3, A5, Legal or a custom paper size, scaled to fit and centred.',
  intro:
    'Turn a Letter document into A4 for a European printer, bring a mix of page sizes onto one paper size, or put a small receipt scan on a full sheet. Each page is scaled in proportion until it fits the paper and is centred, so nothing is stretched or cut off; any space left over is blank.\n\nLandscape pages get landscape paper unless you choose one orientation for all. The page content is not redrawn: text stays selectable, images keep their resolution, and links and comments move with what they point at.',
  keywords: [
    'a4 to letter',
    'letter to a4',
    'change paper size',
    'scale pdf',
    'fit to page',
    'page size',
    'legal',
    'a3',
    'a5',
  ],
  related: [
    'pdf/add-pdf-margins',
    'pdf/crop-pdf',
    'pdf/rotate-pdf',
    'pdf/pdf-n-up',
    'pdf/pdf-page-dimensions',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded.',
    'For every page, the visible area is scaled by the same factor across and down until it just fits the chosen paper, then centred on it.',
    'The original drawing instructions are kept and wrapped in a scaling step, so the result is as sharp as the original. Several files come back together as a zip.',
  ],
  faq: [
    {
      q: 'Will my pages be stretched or cut off?',
      a: 'No. Pages keep their proportions, so when the shape differs from the paper there is a blank band on two sides instead. Content that was already hidden outside the page’s visible area stays hidden.',
    },
    {
      q: 'What does Match each page do?',
      a: 'It gives landscape pages landscape paper and portrait pages portrait paper. Choose Portrait or Landscape to put every page the same way round. Pages that are turned in the file keep their turn.',
    },
    {
      q: 'Does it lower the quality?',
      a: 'No. Nothing is converted to an image: the page’s own text, vector drawings and images are reused at a new scale, so the result prints exactly as sharply.',
    },
    {
      q: 'Is anything lost?',
      a: 'Bookmarks, links, comments and form fields stay, and links and comments move with the content. Printer trim and bleed boxes are removed, since they no longer describe the new page. Password-protected PDFs are refused with a message.',
    },
    {
      q: 'How large can the files be?',
      a: 'Each PDF can be up to 500 MB, with up to 50 files at once. A custom size can be anything from about 1 mm to 5080 mm (200 inches) a side, the range a PDF page allows.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Resize pages',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 50 },
});
