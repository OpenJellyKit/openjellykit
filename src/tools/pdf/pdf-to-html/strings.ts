import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-to-html', {
  headings: 'Turn larger text into headings',
  headingsHelp: 'Short blocks set clearly larger than the body text become h1 to h3.',
  pageBreaks: 'Mark where each page ends',
  pageBreaksHelp: 'Adds a horizontal rule between pages.',
  action: 'Convert to HTML',
  dropTitle: 'Drop PDFs here',
  loadingEngine: 'Loading PDF engine',
  pageOf: (number: number, total: number) => `Reading page ${number} of ${total}`,
  noText: 'This PDF has no text to convert.',
  noTextHelp:
    'Its pages are probably scanned images. Convert them to images and run them through Image to Text to recognise the words.',
});
