import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/contact-sheet', {
  page: 'Page',
  a4Portrait: 'A4 portrait',
  a4Landscape: 'A4 landscape',
  letterPortrait: 'Letter portrait',
  letterLandscape: 'Letter landscape',
  columns: 'Columns',
  captions: 'Show file names',
  format: 'Save as',
  pdf: 'PDF',
  png: 'PNG',
  formatHelp: 'PDF keeps every page in one file. PNG saves one image per page.',
  make: 'Make contact sheet',
  dropImagesHere: 'Drop images here',
  dropHint: 'Two or more. They are placed in the order of the list.',
  placing: (done: number, total: number) => `Placing image ${done} of ${total}`,
  savingPage: (page: number, pages: number) => `Saving page ${page} of ${pages}`,
  loadingPdf: 'Preparing the PDF',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  ellipsis: '…',
});
