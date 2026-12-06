import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-n-up',
  category: 'pdf',
  title: 'PDF N-Up: Several Pages per Sheet',
  description:
    'Put 2, 4, 6, 9 or 16 PDF pages side by side on each sheet, to print handouts or save paper, in the sheet size and order you choose.',
  intro:
    'Print slides as handouts, proof a long document on fewer sheets, or fit a booklet’s spreads onto one page. Choose how many pages go on each sheet, the sheet size, and the order they fill it in, across rows or down columns, from the left or from the right.\n\nEach page is scaled to fit its place and centred, keeping its proportions, and turned pages are placed the way they display. Pages stay sharp because they are placed as they are, not turned into pictures: text remains text you can select and search.',
  keywords: [
    'pages per sheet',
    'multiple pages per page',
    'handout',
    '2 up',
    '4 up',
    'print slides',
    'save paper',
    'thumbnail sheet',
    'side by side',
    'imposition',
  ],
  related: [
    'pdf/pdf-booklet',
    'pdf/resize-pdf-pages',
    'pdf/add-pdf-page-numbers',
    'pdf/extract-pdf-pages',
    'pdf/merge-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'The PDF is opened in your browser; nothing is uploaded.',
    'The sheet is divided into equal cells inside its margin, with the gap you chose between them. Best fit picks the orientation that shows the pages largest.',
    'Pages fill the cells in the order you chose, each scaled to fit and centred; the last sheet keeps any cells it does not need blank.',
    'Pages are placed as vector content, so nothing is rasterised and text stays selectable.',
  ],
  faq: [
    {
      q: 'Will the text get blurry?',
      a: 'No. Each page is placed as it is, drawn smaller, not turned into an image, so it prints as sharply as the original at that size.',
    },
    {
      q: 'Do links and form fields still work?',
      a: 'No. Links, form fields and comments belong to the original page layout, and they are left out of the new sheets. The visible content is all there.',
    },
    {
      q: 'What happens to pages of different sizes?',
      a: 'Every page is fitted into its own cell, keeping its proportions, so a landscape page among portrait ones is simply drawn smaller. Best fit chooses the orientation from the first page.',
    },
    {
      q: 'How large a PDF can it take?',
      a: 'Files up to 200 MB, one at a time. Very large files can take a while, because everything happens in your browser.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Put pages side by side',
    intent: 'organize',
    relevance: 25,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
