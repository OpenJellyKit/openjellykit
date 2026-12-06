import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'duplicate-pdf-pages',
  category: 'pdf',
  title: 'Duplicate PDF Pages',
  description:
    'Repeat chosen pages of a PDF a set number of times, placed right after the original page or gathered as extra sets at the end of the file.',
  intro:
    'Need three copies of a sign-in sheet inside the handout, or a spare form page after each section? Type the pages to repeat, say how many extra copies of each you want, and choose where they go: straight after the original page, or gathered as extra sets at the end of the file.\n\nCopies point at the same page content as the original rather than storing it again, so the file grows very little however many you add. Every original page stays where it was.',
  keywords: [
    'repeat pages',
    'copy pages',
    'clone page',
    'multiple copies',
    'insert copies',
    'double pages',
  ],
  related: [
    'pdf/extract-pdf-pages',
    'pdf/merge-pdf',
    'pdf/split-pdf',
    'pdf/reverse-pdf-pages',
    'pdf/rotate-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'The PDF is opened in your browser; nothing is uploaded.',
    'With "right after each page", every chosen page is followed by its copies: duplicating pages 1 and 3 of a three-page file once gives 1, 1, 2, 3, 3.',
    'With "at the end", the chosen pages are appended as whole extra sets in document order: the same choice gives 1, 2, 3, 1, 3.',
  ],
  faq: [
    {
      q: 'Will the file get much bigger?',
      a: 'Hardly. Each copy is a new page entry that reuses the original page’s text, images and fonts, so even dozens of copies add only a few kilobytes.',
    },
    {
      q: 'How many copies can I make?',
      a: 'Up to 100 extra copies of each chosen page, and up to 10,000 pages in the finished file. A choice that would go past either is refused with a message.',
    },
    {
      q: 'Do form fields on a copied page work separately?',
      a: 'No. Copies show the same content as the original, including any filled-in values. Fill in a form before duplicating it, not after.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Duplicate pages',
    intent: 'organize',
    relevance: 20,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
