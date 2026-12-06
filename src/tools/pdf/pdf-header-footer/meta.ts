import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-header-footer',
  category: 'pdf',
  title: 'Add Header and Footer to PDF',
  description:
    'Put text at the top and bottom of PDF pages, left, centre or right, with page numbers, totals, the file name and the date.',
  intro:
    'Give a report, a set of minutes or a bundle of exhibits a running header and footer. There are six boxes: left, centre and right at the top, and the same at the bottom. Type plain text, or use {page}, {pages}, {name} and {date} to fill in the page number, the last page number, the file name and today’s date on each page.\n\nChoose the text size, color, boldness and distance from the edge, which page counts as number 1, and which pages get the text. Pages that are turned sideways get their header across the top as you see it. Latin text is written as real, selectable PDF text; text in other scripts, such as Greek, Cyrillic, Chinese or emoji, is drawn as a sharp image instead. A box too long to fit between the margins is made smaller on that page.',
  keywords: [
    'running header',
    'page header',
    'page footer',
    'page x of y',
    'add text to pdf',
    'document title on every page',
    'letterhead',
    'confidential footer',
    'stamp file name',
  ],
  related: [
    'pdf/add-pdf-page-numbers',
    'pdf/pdf-date-stamp',
    'pdf/watermark-pdf',
    'pdf/pdf-bates-numbering',
    'pdf/add-pdf-margins',
    'pdf/merge-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded.',
    'For every chosen page the placeholders are filled in, and each non-empty box is drawn at its corner or edge, measured from the page as it is displayed.',
    'Text the standard PDF font can write (Western European letters, digits and punctuation) stays selectable text. Any other characters are drawn with your device’s fonts and embedded as an image on the same line.',
    'The rest of the file is saved as it was. Several files come back together as a zip.',
  ],
  faq: [
    {
      q: 'How do I write “Page 3 of 12”?',
      a: 'Type Page {page} of {pages} in a box. {page} is the page’s number and {pages} the number of the last page, so both follow the first-page number you set. To print a literal brace, type it twice: {{ or }}.',
    },
    {
      q: 'Can I leave the cover page out?',
      a: 'Yes. Choose a typed list and enter 2- to skip page 1. Set the number of the first page to 0 if the cover should not count, so the page after it reads 1.',
    },
    {
      q: 'Does it work with Greek, Cyrillic, Chinese or emoji?',
      a: 'Yes, but that part of the text becomes an image drawn with your device’s fonts rather than selectable text. Digits and Latin letters on the same line stay real text. If a script shows as empty boxes, your device has no font for it.',
    },
    {
      q: 'Will it cover what is already on the page?',
      a: 'The text is drawn on top of the page, so if the page has content right at the edge they can overlap. Increase the distance from the edge, or add margins first.',
    },
    {
      q: 'How large a file can it handle?',
      a: 'Each PDF can be up to 300 MB and you can add up to 50 at once. Password-protected PDFs are refused with a message; remove the password first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Add header and footer',
    intent: 'edit',
    relevance: 35,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024, maxFiles: 50 },
});
