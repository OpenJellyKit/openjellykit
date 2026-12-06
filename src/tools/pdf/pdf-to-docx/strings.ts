import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-to-docx', {
  headings: 'Turn larger text into headings',
  headingsHelp: 'Short lines set clearly larger than the body text become Heading 1 to 3.',
  pageBreaks: 'Start each PDF page on a new page',
  pageBreaksHelp:
    'Off: the text flows on, and a paragraph cut by a page end is joined back together.',
  images: 'Include images',
  imagesHelp: 'Pictures the PDF draws are placed where they appear among the paragraphs.',
  action: 'Convert to Word',
  dropTitle: 'Drop a PDF here',
  loadingEngine: 'Loading PDF engine',
  pageOf: (number: number, total: number) => `Reading page ${number} of ${total}`,
  writing: 'Writing the Word document',
  imageAlt: (page: number) => `Image from page ${page} of the PDF`,
  noText: 'This PDF has no text to convert.',
  noTextHelp:
    'Its pages are probably scanned pictures. Make the PDF searchable with OCR first, then convert it.',
  passwordProtected: 'This PDF is password protected.',
  passwordHelp: 'Remove the password first, then convert the unlocked copy.',
  damaged: 'This file could not be read as a PDF.',
  damagedHelp: 'It may be damaged or not a PDF at all. Try opening and saving it again first.',
  tooManyPages: (pages: number, max: number) =>
    `This PDF has ${formatNumber(pages, 0)} pages. This tool converts up to ${formatNumber(max, 0)}.`,
  tooManyPagesHelp: 'Split it into smaller parts first and convert each one.',
  notesHeading: 'What was left out of the Word document',
  notesImagesSkipped: (count: number) =>
    `${pluralize(count, 'image')} could not be included: the document reached its limit for images, or the image could not be read.`,
  notesPagesWithoutText: (pages: string) =>
    `No text was found on these pages, which are probably scanned: ${pages}. Only their images were kept.`,
});
