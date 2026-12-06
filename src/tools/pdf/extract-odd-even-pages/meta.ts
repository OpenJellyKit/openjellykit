import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-odd-even-pages',
  category: 'pdf',
  title: 'Extract Odd or Even PDF Pages',
  description:
    'Save only the odd or only the even pages of a PDF, optionally reversed, to print both sides on a printer that cannot do it by itself.',
  intro:
    'Printing on both sides with a printer that cannot do it by itself takes two passes: print the odd pages, turn the stack over, then print the even pages. This tool makes the two files for that, one holding pages 1, 3, 5 and so on, the other pages 2, 4, 6.\n\nTurn on reverse when your printer stacks pages face up, so the even pages come out in the right order on the second pass. It is also handy for splitting a scan that interleaves two documents.',
  keywords: [
    'manual duplex',
    'double sided printing',
    'print both sides',
    'alternate pages',
    'every other page',
    'front and back',
  ],
  faq: [
    {
      q: 'How do I print double-sided by hand with this?',
      a: 'Make an odd-pages file and print it. Put the printed stack back in the tray, turned as your printer needs, then make an even-pages file and print that. If the second side comes out in the wrong order, run it again with reverse on.',
    },
    {
      q: 'What if the document has an odd number of pages?',
      a: 'The odd file then has one page more than the even file. For hand duplexing, take the last sheet off the stack before the second pass, or add a blank page at the end first.',
    },
    {
      q: 'Are pages numbered as printed on them?',
      a: 'No. Odd and even count the pages of the file from 1, whatever numbers are printed on the pages themselves.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Extract odd or even pages',
    intent: 'organize',
    relevance: 25,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/extract-pdf-pages', values: { select: 'odd' } },
});
