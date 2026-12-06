import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'split-pdf',
  category: 'pdf',
  title: 'Split PDF',
  description:
    'Split a PDF into separate files by page range, into single pages, or every few pages, with every page copied without re-encoding.',
  intro:
    'Pull the pages you need out of a PDF. Extract a chapter by typing its page range, break a scan into one file per page, or cut a long document into equal parts for emailing.\n\nPages are copied without re-encoding, so quality is unchanged and text remains selectable. The original file never leaves your device.',
  keywords: [
    'split pdf',
    'extract pages',
    'separate pdf',
    'pdf splitter',
    'page range',
    'cut pdf',
    'divide pdf',
    'remove pages',
    'pdf pages',
    'document',
  ],
  related: ['pdf/merge-pdf', 'pdf/pdf-to-images', 'pdf/compress-pdf', 'files/zip-maker'],
  flags: { heavy: true },
  howItWorks: [
    'The PDF is parsed in your browser and the chosen pages are copied into one or more new documents.',
    'In range mode, each comma-separated group becomes its own file: "1-3, 7, 10-" produces three PDFs. A trailing dash means "to the last page".',
    'Results download individually, or together as a zip when there are several.',
  ],
  faq: [
    {
      q: 'How do I write page ranges?',
      a: 'Use page numbers as shown in your PDF reader, starting at 1. Separate groups with commas: "2-5" is pages two to five, "8" is a single page, "12-" is page twelve to the end and "-3" is the first three pages.',
    },
    {
      q: 'Can I remove pages rather than extract them?',
      a: 'Yes, by extracting everything else. To drop page 4 from a ten-page file, use the range "1-3, 5-10" with "one file" turned on, which gives you a single PDF without it. Links that pointed to the dropped page are removed too.',
    },
    {
      q: 'Does splitting reduce quality?',
      a: 'No. Page content, fonts and images are copied byte for byte. Each output is usually smaller than the original simply because it contains fewer pages.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Split',
    intent: 'organize',
    relevance: 85,
    boostWhen: ['manyPages'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 150 * 1024 * 1024 },
});
