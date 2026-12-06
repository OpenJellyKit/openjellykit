import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders pdf/resize-pdf-pages with the values below as
 * its starting point. It has no code of its own.
 */
export default defineTool({
  slug: 'resize-pdf-to-letter',
  category: 'pdf',
  title: 'Resize PDF to US Letter Size',
  description:
    'Fit each page of a PDF onto US Letter, 8.5 × 11 inches, scaled evenly and centred, so A4 documents print whole in North America.',
  intro:
    'A4 is 17.6 mm taller than Letter. Send an A4 document to a printer in the United States, Canada or Mexico at actual size and the bottom of each page, often the footer and page number, can fall off the sheet. Offices and schools there work on Letter, and so do their print rooms. This page puts every page on 612 × 792 points, exact Letter size.\n\nA file that mixes sizes comes out even: pages already on Letter keep their size, A4 pages shrink to about 94% and Legal pages to about 79%, and smaller pages such as A5 are enlarged to fill the sheet unless you turn that off. Proportions are kept, landscape pages go on landscape Letter, and text stays text rather than becoming a picture.',
  keywords: [
    'convert pdf to letter',
    'a4 to letter',
    'letter size pdf',
    'american paper size',
    '8.5 x 11',
    'fit pdf on letter',
    'print a4 in usa',
    'change page size',
  ],
  related: [
    'pdf/resize-pdf-pages',
    'pdf/resize-pdf-to-a4',
    'pdf/pdf-page-dimensions',
    'pdf/add-pdf-margins',
    'pdf/pdf-n-up',
  ],
  faq: [
    {
      q: 'Why does my A4 PDF get cut off on Letter paper?',
      a: 'At 100% scale an A4 page, 297 mm tall, does not fit on a Letter sheet, 279.4 mm tall, so the printer drops what runs past the edge. Resizing first makes every page exactly Letter, so it prints whole at 100%.',
    },
    {
      q: 'How much smaller does the content get?',
      a: 'An A4 page is scaled to about 94% to fit the Letter height. Text set at 10 points prints at roughly 9.4, which is still comfortable to read. Pages that are already Letter size are left at their size.',
    },
    {
      q: 'Why are there blank strips at the sides?',
      a: 'A4 is narrower and taller than Letter. Keeping the proportions means fitting the height, so a little width is left over and split evenly between the left and right edges, about 9 mm each.',
    },
    {
      q: 'Is Legal size available too?',
      a: 'Yes. Paper size also offers Legal, 8.5 × 14 inches, as well as A3, A4, A5 and a custom size in millimetres or inches.',
    },
    {
      q: 'Can a resized form still be filled in?',
      a: 'Yes. Each fillable field is moved and scaled with the page it sits on, so it stays over its box and still takes typing. Bookmarks still open the right page.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Resize to Letter',
    intent: 'edit',
    relevance: 35,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/resize-pdf-pages', values: { size: 'letter' } },
});
