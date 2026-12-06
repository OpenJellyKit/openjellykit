import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-pdf-page-numbers',
  category: 'pdf',
  title: 'Add Page Numbers to PDF',
  description:
    'Number the pages of a PDF in any corner or edge, with your own format, start number and choice of pages.',
  intro:
    'Add page numbers to a report, thesis, manual or merged bundle before you send or print it. Write the format you want, such as “Page {n} of {total}” or “– {n} –”, choose a corner or the centre of the top or bottom edge, and set the size, font, colour and distance from the edge.\n\nSkip the cover, number only the pages you list, start from any number, or use Roman numerals for front matter. Numbers are drawn over the existing page, which is otherwise left exactly as it was, and turned pages are numbered where they display. Several PDFs can be numbered at once, each counting from the start.',
  keywords: [
    'paginate',
    'pagination',
    'page count',
    'footer number',
    'number pages',
    'page x of y',
    'roman numerals',
    'insert page numbers',
    'foliation',
  ],
  related: [
    'pdf/pdf-bates-numbering',
    'pdf/pdf-header-footer',
    'pdf/merge-pdf',
    'pdf/pdf-date-stamp',
    'pdf/watermark-pdf',
    'pdf/pdf-booklet',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded.',
    'The chosen pages are counted from your first number, so with the cover skipped the second page can show 1. {total} becomes the last number used.',
    'Digits and Western European letters are written as real text in Helvetica, Times or Courier, so they stay selectable. Characters those fonts lack, such as Chinese, Greek or Arabic, are drawn by your browser and placed as a small image.',
    'Only the numbers are added; the rest of each page and file is kept.',
  ],
  faq: [
    {
      q: 'Can I skip the cover or title pages?',
      a: 'Yes. Choose "All but the first", or a typed list such as 3-40. Counting starts at the first chosen page with the first number, so set that to 1 to have page 3 show 1.',
    },
    {
      q: 'Can I write the format in another language?',
      a: 'Yes. Text in any script your browser can display works. Words the standard PDF fonts cannot draw, such as “第” or “Σελίδα”, are placed as a sharp image rather than as selectable text; the digits stay text unless the line is in a right-to-left script.',
    },
    {
      q: 'Does it change anything else in the PDF?',
      a: 'No. The numbers are drawn on top of each page; the content, bookmarks, links and form fields are kept. If a page already has text where the number goes, the two will overlap, so pick another position or a larger distance from the edge.',
    },
    {
      q: 'What does {total} show if I skip pages?',
      a: 'The last number used. With the cover skipped in a ten-page file and numbering from 1, the pages read 1 of 9 to 9 of 9.',
    },
    {
      q: 'How many files, and how large?',
      a: 'Each PDF can be up to 300 MB, and up to 50 at a time, all with the same settings. Encrypted PDFs must be unlocked first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    minFiles: 1,
    action: 'Add page numbers',
    intent: 'edit',
    relevance: 55,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 50 },
});
