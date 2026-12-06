import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-booklet',
  category: 'pdf',
  title: 'PDF Booklet Maker',
  description:
    'Rearrange a PDF two pages to a side in saddle-stitch order, so the printed sheets fold into a booklet.',
  intro:
    'Turn a programme, zine, manual or order of service into a booklet you can print at home. The pages are rearranged two to a side in the order a folded booklet needs, so after printing you stack the sheets, fold them down the middle and staple along the fold.\n\nIf the page count is not a multiple of four, blank pages are added at the end to make it up. Pages keep their proportions and are scaled to fit half of the sheet you choose, or kept at full size on a sheet twice as wide. Books read right to left can be bound on the right edge instead.',
  keywords: [
    'saddle stitch',
    'imposition',
    'fold',
    'zine',
    'brochure',
    'pamphlet',
    'print booklet',
    'booklet printing',
    'duplex',
    'program',
  ],
  related: [
    'pdf/pdf-n-up',
    'pdf/add-pdf-page-numbers',
    'pdf/resize-pdf-pages',
    'pdf/merge-pdf',
    'pdf/reorder-pdf-pages',
  ],
  flags: { heavy: true },
  howItWorks: [
    'The PDF is opened in your browser; nothing is uploaded.',
    'The page count is rounded up to a multiple of four with blank pages at the end, because each folded sheet carries four pages.',
    'Each sheet gets the outermost unused pages: the last and the first on its front, the second and the second-to-last on its back, working inwards.',
    'Pages are placed as vector content, scaled to fit half a landscape sheet, so text stays sharp and selectable.',
  ],
  faq: [
    {
      q: 'How do I print it?',
      a: 'Print double-sided and choose to flip on the short edge, at actual size rather than fit to page. Keep the sheets in the order they come out, fold the stack in half and staple on the fold.',
    },
    {
      q: 'Why are there blank pages at the end?',
      a: 'A folded sheet holds four pages, so a booklet’s page count must be a multiple of four. Up to three blank pages are added after your last page to make it up. To put them elsewhere, add blank pages to your PDF first.',
    },
    {
      q: 'Does it allow for paper creep in thick booklets?',
      a: 'No. Inner sheets of a thick booklet stick out a little at the open edge once folded, and this tool does not shift pages to compensate. For more than about 40 pages, trim the edge after folding or make several smaller booklets.',
    },
    {
      q: 'Will links and form fields still work?',
      a: 'No. Links, form fields and comments belong to the original page layout, so they are left out. Everything visible on the pages is kept.',
    },
    {
      q: 'How large a PDF can it take?',
      a: 'Files up to 200 MB, one at a time. Everything happens in your browser, so a very large file can take a while.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a booklet',
    intent: 'organize',
    relevance: 25,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
