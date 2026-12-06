import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders pdf/resize-pdf-pages with the values below as
 * its starting point. It has no code of its own. A4 happens to be the host's
 * default too; it is written out because it is what this route is for.
 */
export default defineTool({
  slug: 'resize-pdf-to-a4',
  category: 'pdf',
  title: 'Resize PDF to A4 Paper Size',
  description:
    'Convert every page of a PDF to A4, 210 × 297 mm, scaled in proportion and centred, ready for European printers and forms.',
  intro:
    'A document made on US Letter paper is a little wider and noticeably shorter than A4. Printed in Europe, Asia or Australia at actual size it can lose a few millimetres at the sides and leave a gap at the foot of every sheet, and a portal that asks for A4 may refuse it. This page gives every page true A4 dimensions, 595.28 × 841.89 points.\n\nEach page is shrunk or enlarged by one factor across and down, so text and drawings keep their shape, and centred. A Letter page comes out about 3% smaller with a blank band of roughly 13 mm above and below. Landscape pages land on landscape A4, and text stays sharp and selectable.',
  keywords: [
    'convert pdf to a4',
    'letter to a4',
    'a4 size pdf',
    'change page size to a4',
    'fit pdf on a4',
    'print on a4',
    '210 x 297',
    'iso paper',
  ],
  related: [
    'pdf/resize-pdf-pages',
    'pdf/resize-pdf-to-letter',
    'pdf/pdf-page-dimensions',
    'pdf/add-pdf-margins',
    'pdf/crop-pdf',
  ],
  faq: [
    {
      q: 'Why not just tick “fit to page” when printing?',
      a: 'That works for one printout on one printer. A PDF that is already A4 prints the same everywhere, can be sent to a print shop or uploaded where A4 is required, and needs nobody to remember a setting.',
    },
    {
      q: 'Will a Letter page be stretched to fill A4?',
      a: 'No. Letter is 215.9 × 279.4 mm, so it is scaled to the A4 width, about 97% of its size, and the extra height becomes an even blank band at the top and bottom. Nothing is distorted or trimmed.',
    },
    {
      q: 'What about pages smaller than A4, like receipts or A5?',
      a: 'They are enlarged to fill the sheet by default. Turn off Enlarge smaller pages to fill to keep them at their size, centred on the A4 page.',
    },
    {
      q: 'Does a landscape page turn into a portrait one?',
      a: 'No. With Orientation on Match each page, a landscape page goes onto landscape A4, 297 × 210 mm. Choose Portrait to put every page upright on the sheet, scaled down to fit.',
    },
    {
      q: 'Can I convert several PDFs at once?',
      a: 'Yes, up to 50 files of up to 500 MB each, opened and resized in this browser. More than one file comes back as a single zip. Password-protected PDFs are refused with a message.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Resize to A4',
    intent: 'edit',
    relevance: 35,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/resize-pdf-pages', values: { size: 'a4' } },
});
