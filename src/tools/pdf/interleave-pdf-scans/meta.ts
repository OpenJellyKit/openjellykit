import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'interleave-pdf-scans',
  category: 'pdf',
  title: 'Interleave PDF Scans',
  description:
    'Weave a fronts PDF and a backs PDF from a one-sided scanner into a single two-sided document, with the reversed backs put back in order.',
  intro:
    'A scanner that reads only one side of the paper leaves you with two files: every front, then, after you turn the stack over, every back in reverse. This tool zips them back together into front 1, back 1, front 2, back 2 and so on, as if the pages had been scanned double-sided.\n\nAdd the fronts file first and the backs file second. The backs are read from their last page by default, which is how they come out when you flip the stack; turn that off if your backs are already in order. Pages are copied without re-encoding, so the scans keep their quality.',
  keywords: [
    'double sided scan',
    'duplex scan',
    'collate scans',
    'front and back',
    'combine odd and even pages',
    'shuffle pages',
    'single sided scanner',
  ],
  related: [
    'pdf/merge-pdf',
    'pdf/reverse-pdf-pages',
    'pdf/extract-odd-even-pages',
    'pdf/rotate-pdf',
    'pdf/remove-pdf-page-ranges',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Both PDFs are opened in your browser; nothing is uploaded.',
    'Pages are taken in turn: the first front, then the matching back, then the next front. With the reverse option on, the matching back for front 1 is the last page of the backs file.',
    'If one file has more pages than the other, its extra pages follow at the end in order, so a last sheet with no back still closes the document.',
  ],
  faq: [
    {
      q: 'Which file is the fronts and which is the backs?',
      a: 'The first file in the list is treated as the fronts and named in the result. If you added them the other way round, reorder the list before you start.',
    },
    {
      q: 'My backs are upside down. What can I do?',
      a: 'Interleave first, then use the rotate tool on the even pages with a half turn. The backs land on the even pages of the result.',
    },
    {
      q: 'What if the two files have different page counts?',
      a: 'The pages are paired until the shorter file runs out, and the remaining pages of the longer file follow at the end. Check the result if a blank back was skipped somewhere other than the last sheet.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    minFiles: 2,
    maxFiles: 2,
    action: 'Interleave scans',
    intent: 'organize',
    relevance: 30,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: {
    maxInputBytes: 400 * 1024 * 1024,
    maxTotalBytes: 600 * 1024 * 1024,
    warnBytes: 100 * 1024 * 1024,
  },
});
