import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'label-sheet-printer',
  category: 'business',
  title: 'Label Sheet Printer',
  description:
    'Turn a list of addresses or a CSV file into a PDF laid out for standard sheets of sticky labels, ready to print.',
  intro:
    'Paste addresses from a spreadsheet, open a CSV file or type labels as blocks of lines, then choose the sheet you have: common US Letter and A4 layouts such as 30 labels of 2⅝ × 1 inch, or any custom size in millimetres. The tool makes a PDF with one page per sheet and each label’s text centred in its box, made smaller where needed so long lines still fit.\n\nWith a header row you can arrange each label with column names, such as putting city, state and ZIP on one line. Skip labels you have already used on a part-used sheet, print several copies of each, add outlines for a test print and nudge everything if your printer places it slightly off.',
  keywords: [
    'address labels',
    'mailing labels',
    'mail merge',
    'csv to labels',
    'sticker sheet',
    'label template',
    'print labels',
    'return address labels',
    'shipping labels',
    'envelope labels',
  ],
  related: [
    'data/csv-cleaner',
    'business/packing-slip-generator',
    'business/barcode-generator',
    'business/business-card-maker',
    'pdf/text-to-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'Each row of a CSV, or each block of lines separated by a blank line, becomes one label. Without a layout, each non-empty column goes on its own line.',
    'Sheet layouts are stored as label size, count and gaps, and centred on the page as these sheets are made. The custom option takes your own sizes in millimetres.',
    'Text starts at the size you choose and is made smaller, down to 5 pt, until every line fits its label. Lines are never wrapped; text that still does not fit is cut short and reported.',
    'The PDF is written in a background worker with the Liberation Sans font, which covers Latin, Greek and Cyrillic letters.',
  ],
  faq: [
    {
      q: 'Which label sheets does it support?',
      a: 'Letter sheets of 30, 20, 14, 10, 6 and 80 labels, and A4 sheets of 21, 24, 14, 8 and 40, described by label size so you can match them to the pack. For anything else, choose Custom size and enter the label width, height, gaps and counts.',
    },
    {
      q: 'Why do my labels not line up when printed?',
      a: 'Print the PDF at 100% or “Actual size”; “Fit to page” shrinks it. If it is still slightly off, print a test on plain paper with outlines on, hold it against a label sheet and use the move right and move down options to correct it.',
    },
    {
      q: 'How do I put city, state and ZIP on one line?',
      a: 'Keep “First row holds column names” on and write a label layout such as {Name}, then {Street}, then {City}, {State} {ZIP} on separate lines. Lines that come out empty, such as a missing company, are left out.',
    },
    {
      q: 'How many labels can it make?',
      a: 'Up to 10,000 labels at a time, from up to 2 MB of text. Each sheet becomes a page of the PDF.',
    },
    {
      q: 'Can I print labels in other languages?',
      a: 'Latin, Greek and Cyrillic text works, including accented letters. Characters the font does not have, such as Chinese or emoji, are named so you can remove them, and right-to-left and Indic scripts are not supported.',
    },
    {
      q: 'Are my addresses uploaded?',
      a: 'No. The list is read and the PDF is made in your browser. The only download is the font, from this site, the first time you make a PDF.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/plain'],
    maxFiles: 1,
    action: 'Print as labels',
    intent: 'create',
    relevance: 30,
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxTextBytes: 2 * 1024 * 1024, maxInputBytes: 2 * 1024 * 1024 },
});
