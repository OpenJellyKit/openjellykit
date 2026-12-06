import { defineStrings } from '@/lib/strings';

/** The words of the PDF stage area, src/ui/pdf-stage/. */
export const s = defineStrings('ui/pdf-stage', {
  pages: 'Pages',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  pageOf: (page: number, total: number) => `Page ${page} of ${total}`,
  goToPage: 'Go to page',
  marksOnPage: (count: number) => (count === 1 ? '1 on this page' : `${count} on this page`),

  drawingPage: (page: number) => `Drawing page ${page}…`,
  pageFailed: (page: number) => `Page ${page} could not be drawn.`,
  pageFailedDetail: 'The rest of the document is still open. Try another page.',
  noCanvas: 'This browser could not create a drawing surface for the page.',
  noCanvasDetail: 'Close other tabs to free memory, then try again.',
  unreadable: (name: string) => `${name} could not be read as a PDF.`,
  unreadableDetail: 'It may be damaged, or not a PDF at all.',
  noPages: (name: string) => `${name} has no pages.`,

  // The password prompt.
  lockedTitle: (name: string) => `${name} is password protected`,
  passwordLabel: 'Password',
  passwordWrong: 'That password did not open the file. Try again.',
  passwordOpen: 'Open',
  passwordOpening: 'Opening…',
  passwordPrivacy:
    'The password is used in this tab to open the file. It is not stored and never sent.',

  // Marks on the page.
  handle: 'Resize',
  markAt: (label: string, left: number, top: number, width: number, height: number) =>
    `${label}: ${left}% from the left, ${top}% from the top, ${width}% wide, ${height}% high.`,
  markRemoved: (label: string) => `${label} removed.`,
  keysHelp:
    'Arrow keys move the selected box, with Shift for larger steps. Alt with an arrow key resizes it. Delete removes it.',
});
