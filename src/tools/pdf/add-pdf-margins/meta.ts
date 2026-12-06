import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-pdf-margins',
  category: 'pdf',
  title: 'Add PDF Margins',
  description:
    'Make PDF pages larger with blank space on the sides you choose, for a binding gutter, hole punching or notes.',
  intro:
    'Add room around a PDF without shrinking what is on it. Each page grows by the amounts you enter for the top, right, bottom and left, in millimetres, inches or points, and the content stays exactly as it was, so the new space is blank.\n\nUse a wide left margin for a ring binder or for handwritten notes, or switch on mirroring for double-sided printing so the extra space sits on the binding side of every sheet. Nothing is redrawn: text stays selectable and links keep working.',
  keywords: [
    'gutter',
    'binding margin',
    'whitespace',
    'padding',
    'border',
    'note space',
    'hole punch',
    'enlarge page',
  ],
  related: [
    'pdf/resize-pdf-pages',
    'pdf/crop-pdf',
    'pdf/pdf-booklet',
    'pdf/add-pdf-page-numbers',
    'pdf/rotate-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded.',
    'Every page’s visible area is extended outward by your margins. The content keeps its size and position, so the added space is empty.',
    'Sides are read as you see the page, so a page stored turned sideways still gets its left margin on the left. Several files come back together as a zip.',
  ],
  faq: [
    {
      q: 'Does this shrink my content?',
      a: 'No. The page gets bigger and the content stays the same size. If the result must fit a particular paper size, run it through the page resizer afterwards, which scales everything to fit.',
    },
    {
      q: 'What does swapping left and right on even pages do?',
      a: 'In a double-sided print, page 2 is on the back of page 1, so its binding edge is on the right. With this on, the left margin you enter goes on the right of even pages, keeping it on the bound edge.',
    },
    {
      q: 'Could hidden parts of a page appear in the new margin?',
      a: 'No. Anything outside a page’s visible area, such as content cropped away earlier, is clipped, so the new space shows nothing but blank paper.',
    },
    {
      q: 'Are there limits?',
      a: 'Each PDF can be up to 500 MB, with up to 50 files at once. A page with margins added cannot be more than 5080 mm (200 inches) on a side, the largest a PDF page can be. Password-protected PDFs are refused with a message.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Add margins',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 50 },
});
