import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/split-pdf', {
  split: 'Split',
  byPageRange: 'By page range',
  everyPage: 'Every page',
  everyNPages: 'Every N pages',
  pages: 'Pages',
  eachCommaSeparatedGroup:
    'Each comma-separated group becomes a file. "10-" means page 10 to the end.',
  oneFileWithAll: 'One file with all of these pages',
  pagesPerFile: 'Pages per file',
  splitPdf: 'Split PDF',
  dropAPdfHere: 'Drop a PDF here',
  readingPdf: 'Reading PDF',
  fileOf: (value: number, total: number) => `File ${value} of ${total}`,
  enterThePagesToExtract: 'Enter the pages to extract.',
  forExample137: 'For example: 1-3, 7, 10-',
  isNotAPageRange: (part: string) => `“${part}” is not a page range.`,
  useNumbersAndDashes: 'Use numbers and dashes, such as 2-5, 8 or 12-.',
  pageNumbersStartAt1: 'Page numbers start at 1.',
  runsBackwards: (part: string) => `“${part}” runs backwards.`,
  writeTheLowerPageNumber: 'Write the lower page number first.',
  goesPastTheEnd: (part: string) => `“${part}” goes past the end of the document.`,
  thisPdfHas: (pageCount: number) => `This PDF has ${pluralize(pageCount, 'page')}.`,
  pageCount: (count: number) => pluralize(count, 'page'),
  splitInto: (inputs: number, outputs: number) =>
    inputs === 1
      ? `Split into ${pluralize(outputs, 'PDF')}`
      : `${pluralize(inputs, 'PDF')} split into ${pluralize(outputs, 'PDF')}`,
  thisPdfHasNoPages: 'This PDF has no pages.',
  pagesPerFileMust: 'Pages per file must be at least 1.',
  extracted: 'extracted',
  thisPdfIsPasswordProtected: 'This PDF is password protected.',
  thatFileCouldNot: 'That file could not be read as a PDF.',
  removeThePasswordFirst: 'Remove the password first, then try again.',
  itMayBeDamaged: 'It may be damaged, or not a PDF at all.',
  encrypted: 'This PDF is encrypted.',
  cannotReadEncrypted:
    'This tool cannot read encrypted PDFs. Remove the protection first, then try again.',
  restrictedEncrypted:
    'It opens without a password, but its contents are still encrypted to limit printing, copying or editing, and this tool cannot read them. Remove the restrictions first, then try again.',
});
