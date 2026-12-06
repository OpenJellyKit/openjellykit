import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-scan-effect', {
  color: 'Colour',
  gray: 'Grayscale',
  keepColor: 'Keep colour',
  tilt: 'Tilt',
  tiltNone: 'Straight',
  tiltSlight: 'Slight',
  tiltStrong: 'Noticeable',
  noise: 'Grain',
  blur: 'Softness',
  resolution: 'Resolution',
  dpi100: '100 dpi',
  dpi150: '150 dpi',
  dpi200: '200 dpi',
  resolutionHelp: 'Higher looks sharper and makes a larger file.',
  action: 'Make it look scanned',
  dropTitle: 'Drop PDFs here',
  dropHint: 'Every page becomes a picture of a scanned page.',
  loadingEngine: 'Loading the PDF reader',
  pageOf: (page: number, total: number) => `Scanning page ${page} of ${total}`,
  saving: 'Writing the PDF',
  noCanvas: 'This browser could not create a drawing surface for the page.',
  tooManyPages: (pages: number, max: number) =>
    `This PDF has ${pages.toLocaleString('en')} pages; this tool scans up to ${max.toLocaleString('en')} at a time.`,
  tooManyPagesDetail: 'Split the PDF into parts first, then scan each part.',
  suffix: 'scanned',
});
