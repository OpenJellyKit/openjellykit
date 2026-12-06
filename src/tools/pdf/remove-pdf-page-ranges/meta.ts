import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-pdf-page-ranges',
  category: 'pdf',
  title: 'Remove PDF Page Ranges',
  description:
    'Delete pages from a PDF by typing their numbers and ranges, like 2-4, 9, and keep the rest in their original order and quality.',
  intro:
    'Drop a cover sheet, a blank back page or a whole appendix without opening an editor. List the pages to delete, such as "1, 12-15" or "even", and you get a copy of the PDF with everything else in its original order.\n\nThe pages that stay are copied untouched, so text remains selectable and scans keep their quality. Links that pointed at a removed page are taken out, since they would lead nowhere.',
  keywords: [
    'delete pages',
    'drop pages',
    'cut pages from pdf',
    'remove cover page',
    'take out pages',
    'discard pages',
  ],
  faq: [
    {
      q: 'Does it find blank pages by itself?',
      a: 'No. It removes the pages you list. Look up the numbers of the blank pages in your PDF reader and type them, for example "3, 8, 14".',
    },
    {
      q: 'Does the order of my list matter?',
      a: 'No. Listed pages are removed wherever they are, and the remaining pages keep their original order. Listing a page twice is harmless.',
    },
    {
      q: 'Can I remove every page?',
      a: 'No. A PDF needs at least one page, so a list that covers the whole document is refused with a message rather than producing an empty file.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Remove page ranges',
    intent: 'organize',
    relevance: 30,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/extract-pdf-pages', values: { mode: 'remove', pages: '2-3' } },
});
