import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-letterhead-overlay', {
  layer: 'Letterhead goes',
  under: 'Behind the text',
  over: 'In front',
  layerHelp:
    'Behind suits letterheads and backgrounds. Choose In front for scanned pages or pages with a solid white background, which would hide it.',
  pages: 'Apply to',
  allPages: 'Every page',
  firstPage: 'First page only',
  restPages: 'All but the first',
  placement: 'Size',
  fit: 'Fit, keep proportions',
  stretch: 'Stretch to fill',
  actual: 'Actual size, top left',
  action: 'Apply letterhead',
  dropTitle: 'Drop your document, then the letterhead',
  dropHint: 'The first PDF is the document; the first page of the second is the letterhead.',
  reading: 'Reading the PDFs',
  pageOf: (page: number, pages: number) => `Placing on page ${page} of ${pages}`,
  needTwo: 'Add two PDFs: the document first, then the letterhead.',
  needTwoDetail: (count: number) =>
    count > 2 ? `There are ${count} files; remove all but two.` : 'Only one file was added.',
  blankLetterhead: (name: string) => `The first page of ${name} is blank.`,
  blankLetterheadDetail:
    'It has nothing drawn on it, so there is nothing to place. Check that the letterhead is the second file.',
  noPagesSelected: 'This document has only one page, so “All but the first” leaves nothing to do.',
  noPagesSelectedDetail: 'Choose Every page or First page only.',
});
