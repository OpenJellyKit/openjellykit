import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'contact-sheet',
  category: 'image',
  title: 'Contact Sheet Maker',
  description:
    'Lay out many images as a grid of thumbnails with their file names, on A4 or Letter pages, saved as a PDF or PNG.',
  intro:
    'Review a shoot at a glance, send a client a proof sheet to pick from, or print an index of a folder of pictures. Add the images, choose the page size and how many thumbnails go across, and every image is placed in order with its file name under it, page after page.\n\nPDF puts all the pages in one file, ready to print or email. PNG saves each page as an image. Pages are drawn at 150 pixels per inch, sharp enough for print at their full size.',
  keywords: [
    'proof sheet',
    'thumbnail grid',
    'photo index',
    'print thumbnails',
    'image catalog',
    'photo proofs',
    'thumbnails to pdf',
  ],
  related: [
    'image/image-combiner',
    'pdf/images-to-pdf',
    'image/image-resizer',
    'image/image-splitter',
  ],
  howItWorks: [
    'The page is divided into square cells: the number of columns you choose across, and as many rows as fit between margins.',
    'Each image is decoded by your browser, shrunk to fit its cell without changing its proportions (small images are never enlarged) and drawn with its file name, shortened with an ellipsis if it is too long.',
    'Each page is saved as a JPEG inside a PDF at the exact paper size, or as a PNG image of the page.',
  ],
  faq: [
    {
      q: 'How many thumbnails fit on a page?',
      a: 'With four columns and file names on an A4 portrait page, 20 (four across, five down). More columns make more, smaller thumbnails; turning file names off can fit another row.',
    },
    {
      q: 'Can I print the PDF at full quality?',
      a: 'The PDF pages are images at 150 pixels per inch, which prints thumbnails crisply. It is a proof sheet, not a way to print each photo at full resolution.',
    },
    {
      q: 'How many images can I add?',
      a: 'Up to 300, of up to 100 MB each. They are read one at a time, so a large set takes a while but does not fill your memory.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Make a contact sheet',
    intent: 'create',
    relevance: 35,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['application/pdf', 'image/png'] },
  limits: {
    maxInputBytes: 100 * 1024 * 1024,
    maxFiles: 300,
    maxTotalBytes: 2 * 1024 * 1024 * 1024,
    warnBytes: 40 * 1024 * 1024,
  },
});
