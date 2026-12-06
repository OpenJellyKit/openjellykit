import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-image-to-pdf',
  category: 'pdf',
  title: 'Add an Image or Logo to a PDF',
  description:
    'Place a logo, stamp, signature image or photo on chosen pages of a PDF, at a set position, size and opacity.',
  intro:
    'Put your company logo in the corner of every page, a “Paid” stamp on an invoice, or a photo on a form. Add the PDF and the image together, choose the pages, one of nine positions, the width as a share of the page and how far from the edge, and the image is drawn on top of each page.\n\nThe image is stored once in the file however many pages show it, and the rest of the PDF, text included, is kept exactly as it was. PNG transparency is kept; WebP and other formats are converted by your browser first.',
  keywords: [
    'insert picture into pdf',
    'put logo on pdf',
    'stamp pdf',
    'overlay image',
    'png on pdf',
    'letterhead',
    'place signature image',
    'brand pdf',
  ],
  related: [
    'pdf/watermark-pdf',
    'pdf/add-pdf-page-numbers',
    'pdf/images-to-pdf',
    'pdf/pdf-header-footer',
  ],
  flags: { heavy: true },
  howItWorks: [
    'The PDF and the image are read in your browser. JPEG and PNG images are embedded byte for byte; other formats are redrawn as PNG or JPEG by the browser.',
    'On each chosen page, the image is sized to the share of the page width you pick, kept in proportion, and shrunk if needed so it stays inside the margin.',
    'It is drawn upright as the page is shown, even on pages stored turned, then the PDF is saved with everything else unchanged.',
  ],
  faq: [
    {
      q: 'Can I drag the image to exactly where I want it?',
      a: 'Not yet. Choose one of nine positions, such as top left or bottom centre, and set the distance from the edge in millimetres. Together these cover corners, edges and the centre of the page.',
    },
    {
      q: 'Will a logo with a transparent background stay transparent?',
      a: 'Yes. A PNG’s transparency is kept, so only the logo itself covers the page. You can also lower the opacity to let the page show through the whole image.',
    },
    {
      q: 'Is this the same as signing the document?',
      a: 'No. It places a picture, which anyone could copy. It is not a digital signature and does not prove who signed or that the document is unchanged.',
    },
    {
      q: 'Does the file get much bigger when the image is on every page?',
      a: 'No. The image is stored once and each page refers to it, so the file grows by roughly the size of the image, not the image times the number of pages.',
    },
    {
      q: 'Are there limits?',
      a: 'The PDF can be up to 500 MB and the image up to 50 MB. A PNG can have up to 40 million pixels. Password-protected PDFs are refused with a message.',
    },
  ],
  accepts: {
    kinds: ['application/pdf', 'image:raster'],
    minFiles: 2,
    maxFiles: 2,
    action: 'Place an image',
    intent: 'edit',
    relevance: 35,
    demoteWhen: ['encrypted'],
    mixedKinds: true,
    mustInclude: ['application/pdf', 'image:raster'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: {
    maxInputBytes: 500 * 1024 * 1024,
    maxTotalBytes: 550 * 1024 * 1024,
    warnBytes: 100 * 1024 * 1024,
  },
});
