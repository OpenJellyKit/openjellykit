import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/docx-to-pdf', {
  paper: 'Page size',
  orientation: 'Orientation',
  portrait: 'Portrait',
  landscape: 'Landscape',
  margin: 'Margins',
  mm: 'mm',
  pt: 'pt',
  fontSize: 'Font size',
  lineHeight: 'Line spacing',
  pageNumbers: 'Page numbers',
  noNumbers: 'None',
  numberOnly: '1, 2, 3',
  numberOfTotal: 'Page 1 of 5',
  pageNumberTemplate: 'Page {page} of {pages}',
  pageNumberOnly: '{page}',
  convertToPdf: 'Convert to PDF',
  dropDocuments: 'Drop Word documents here',
  dropHint: 'DOCX files, or click to choose',
  reading: 'Reading the document…',
  layingOut: 'Laying out pages…',
  notADocx: (name: string) =>
    `${name} is not a Word document (.docx). Older .doc files must be saved as .docx first.`,
  protectedDocx: (name: string) =>
    `${name} could not be read. It may be password protected or damaged; remove the password in Word and try again.`,
  unpacksTooLarge: (name: string) =>
    `${name} unpacks to more than 500 MB, too much to read in a browser tab. Split the document, or make its pictures smaller in Word.`,
  empty: (name: string) => `${name} has no text or images to put in a PDF.`,
  images: (count: number) => pluralize(count, 'image'),
  imagesWithDrawings: (count: number, drawings: number) =>
    `${pluralize(count, 'image')}, ${drawings} in a format that will be left out (EMF or WMF)`,
});
