import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-to-text', {
  order: 'Reading order',
  orderStream: 'As stored in the file',
  orderLayout: 'Rebuild lines from positions',
  orderHelp:
    'The file’s own order usually follows columns. Rebuilding from positions fixes text that comes out jumbled, but reads straight across side-by-side columns.',
  between: 'Between pages',
  marker: 'A “Page N” line',
  formFeed: 'Form feed character',
  blank: 'A blank line',
  action: 'Extract text',
  dropTitle: 'Drop PDFs here',
  loadingEngine: 'Loading PDF engine',
  pageOf: (number: number, total: number) => `Reading page ${number} of ${total}`,
  pageMarker: (page: number) => `--- Page ${page} ---`,
  noText: 'This PDF has no text to extract.',
  noTextHelp:
    'Its pages are probably scanned images. Convert them to images and run them through Image to Text to recognise the words.',
});
