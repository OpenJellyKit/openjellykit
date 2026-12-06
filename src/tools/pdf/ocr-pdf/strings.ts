import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/ocr-pdf', {
  // Options
  pagesWithText: 'Pages that already have text',
  skipThem: 'Leave them as they are',
  readThemToo: 'Read them too',
  pagesWithTextHelp:
    'A page counts as having text when its own text layer holds at least 20 letters or digits. Reading it again adds a second, recognised copy of its words.',
  languageNote:
    'Recognition language: English. Other languages are not shipped with this site yet; their words come out wrong or not at all.',

  // Input and actions
  dropTitle: 'Drop a scanned PDF here',
  loadSample: 'Try a sample scan',
  sampleName: 'sample-scanned-minutes.pdf',
  clear: 'Clear',
  run: 'Make searchable',
  cancel: 'Cancel',
  download: 'Download',
  selectedFile: (name: string, size: string) => `${name} (${size})`,
  resultTitle: 'Result',
  emptyTitle: 'No PDF yet',
  emptyText:
    'Choose or drop a scanned PDF. It is read on this device and never uploaded, and its pages keep their original images.',

  // Progress
  reading: 'Reading the file',
  loadingPdfEngine: 'Loading the PDF engine',
  checkingPage: (page: number, total: number) => `Looking for text on page ${page} of ${total}`,
  loadingOcrEngine: 'Loading the text recognition engine',
  drawingPage: (page: number, done: number, total: number) =>
    `Drawing page ${page} (${done} of ${total} to read)`,
  readingPage: (page: number, done: number, total: number) =>
    `Reading page ${page} (${done} of ${total} to read)`,
  saving: 'Writing the searchable PDF',

  // Failures
  tooManyPages: (count: number, max: number) =>
    `This PDF has ${formatNumber(count, 0)} pages. This tool reads up to ${formatNumber(max, 0)} pages at a time.`,
  tooManyPagesHelp: 'Split it into parts, make each part searchable, then merge them again.',
  everyPageHasText: 'Every page of this PDF already has text, so there is nothing to recognise.',
  everyPageHasTextHelp:
    'It is probably searchable already. To read the pages anyway, set “Pages that already have text” to “Read them too”.',
  damagedPage: (page: number) => `Page ${page} has no usable size, so it cannot be drawn.`,
  pageTooLarge: (page: number, width: string, height: string) =>
    `Page ${page} is too large to read: ${width} × ${height} cm.`,
  pageTooLargeHelp:
    'A page this size cannot be drawn sharply enough for its text to be recognised within what a browser can hold. Pages up to about 2 m on a side work.',
  noCanvas: 'This browser could not create a drawing surface for the page.',
  noCanvasHelp: 'Close other tabs to free memory, then try again.',
  drawFailed: (page: number) => `Page ${page} could not be drawn.`,
  drawFailedHelp: 'The page may be damaged, or too complex for the memory this browser has left.',
  recogniseFailed: (page: number) => `The text on page ${page} could not be recognised.`,
  recogniseFailedHelp:
    'The recognition engine stopped. Close other tabs to free memory, then try again.',
  noWordsFound: 'No words were found on the scanned pages.',
  noWordsFoundHelp:
    'The pages may be blank, photographs, handwriting, text in a language other than English, or sideways. Turn sideways pages upright first.',
  nothingWritable: (count: number, characters: string) =>
    count === 1
      ? `1 word was recognised, but it could not be written with the standard PDF font (${characters}), so no searchable file was made.`
      : `${pluralize(count, 'word')} were recognised, but none could be written with the standard PDF font (${characters}), so no searchable file was made.`,
  nothingWritableHelp:
    'Only text in the Western European alphabet can be added. Text in other scripts is not supported yet.',
  documentLost: 'The PDF was closed before its text could be written. Start again.',

  // Result
  madeSearchable: (pages: number, words: number) =>
    `Made ${pluralize(pages, 'page')} searchable with ${pluralize(words, 'recognised word')}.`,
  pagesRead: 'Pages read',
  wordsAdded: 'Words added',
  pagesKept: 'Pages left as they were',
  keptNote: (pages: string, count: number) =>
    count === 1
      ? `Page ${pages} already had text and was left as it was.`
      : `Pages ${pages} already had text and were left as they were.`,
  emptyNote: (pages: string, count: number) =>
    count === 1
      ? `No words were found on page ${pages}, so it is unchanged.`
      : `No words were found on pages ${pages}, so they are unchanged.`,
  leftOutNote: (count: number, characters: string) =>
    `${pluralize(count, 'word')} with characters the standard PDF font cannot hold (${characters}) were left out of the text layer rather than written wrongly.`,
  signedNote:
    'This PDF is digitally signed. Adding the text layer writes the file out again, so its signature will no longer verify: keep the original wherever the signature matters.',
  untouchedNote:
    'The page images are kept exactly as they were: nothing is redrawn or recompressed. The recognised words are added as invisible text on top.',
  checkNote:
    'Recognition is never perfect. Search for a few words you can see on the pages before relying on the result.',

  // The sample: a short typed page, drawn the way a scanner would capture it.
  sampleLines:
    'Harbour Street Community Garden\n\nMinutes of the spring meeting, held on 14 March\n\nPresent: eleven members and two visitors.\n\n1. The new water tank was installed in February\nand holds 1,200 litres.\n\n2. Plot rents stay at 35 pounds a year.\n\n3. The seed swap will take place on 26 April,\nfrom ten in the morning until noon.\n\nNext meeting: 9 May at the garden shed.',
});
