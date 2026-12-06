import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'reverse-pdf-pages',
  category: 'pdf',
  title: 'Reverse PDF Pages',
  description:
    'Flip the page order of a PDF so the last page comes first, for scans fed in backwards, with every page copied exactly as it was.',
  intro:
    'A stack of paper fed into a scanner face up, or printed from the wrong end, comes out with its pages backwards. This tool writes a copy of the PDF in the opposite order: the last page becomes page one and the first becomes the last.\n\nNothing is re-encoded, so every page looks exactly as it did, and each page keeps its own size and orientation. To reverse only part of the document, choose a typed list instead of all pages.',
  keywords: [
    'flip page order',
    'backwards scan',
    'invert order',
    'last page first',
    'descending order',
    'rearrange pdf',
  ],
  faq: [
    {
      q: 'Why are my scanned pages in reverse order?',
      a: 'Many document feeders take the stack face up and scan the top sheet first, which is the last page. Reversing the finished PDF fixes the order without scanning again.',
    },
    {
      q: 'Does reversing change how the pages look?',
      a: 'No. Pages are copied as they are, with their rotation, size and text intact. Only their position in the file changes.',
    },
    {
      q: 'Can I reverse just some of the pages?',
      a: 'Yes. Switch Pages to a typed list, enter for example "1-10", and keep the reverse option on. The new file then holds pages 10 down to 1 only.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Reverse page order',
    intent: 'organize',
    relevance: 20,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/extract-pdf-pages', values: { select: 'all', reverse: true } },
});
