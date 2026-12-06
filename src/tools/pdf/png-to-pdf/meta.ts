import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders pdf/images-to-pdf with the values below as its
 * starting point. It has no code of its own. A4 and fitting the whole image
 * are the host's defaults, so only the narrower margin is set.
 */
export default defineTool({
  slug: 'png-to-pdf',
  category: 'pdf',
  title: 'PNG to PDF Converter',
  description:
    'Put PNG screenshots, diagrams and graphics into one PDF, a page each, kept lossless so text and thin lines stay crisp.',
  intro:
    'Screenshots for a bug report, slides exported as pictures, charts, logos and line drawings are usually PNG, and they suffer when squeezed through JPEG: small text smears and flat colours pick up speckles. Here an ordinary 8-bit PNG goes into the PDF pixel for pixel, compressed only in a way that loses nothing.\n\nEach image gets its own A4 page with a 5 mm border, scaled to fit and centred. Transparent parts show the page beneath, which reads as white on screen and on paper. Set Page size to Same as each image if you would rather each page take the image’s own shape and size. Nothing leaves your device.',
  keywords: [
    'screenshots to pdf',
    'pngs to one pdf',
    'diagram to pdf',
    'lossless pdf',
    'transparent png',
    'chart to pdf',
    'graphics to pdf',
    'save screenshot as pdf',
  ],
  related: [
    'pdf/images-to-pdf',
    'pdf/merge-pdf',
    'pdf/pdf-to-png',
    'image/stitch-screenshots-vertical',
    'image/png-to-jpg',
    'image/image-resizer',
  ],
  faq: [
    {
      q: 'Is the PNG recompressed?',
      a: 'Its pixels are decoded and stored again with the same kind of lossless compression PNG uses, so nothing blurs and each pixel of an ordinary 8-bit PNG keeps its exact value. Two things are not carried over: an embedded colour profile, so a screenshot tagged Display P3 can look slightly less vivid, and the extra precision of a 16-bit PNG, which is reduced to 8 bits per channel.',
    },
    {
      q: 'What happens to a transparent background?',
      a: 'The transparency is kept as a mask, so those areas show the PDF page behind the image. PDF pages have no colour of their own, so viewers and printers show them white.',
    },
    {
      q: 'My screenshot looks small on the A4 page. Why?',
      a: 'A wide screenshot is scaled down until it fits the page width, inside the 5 mm margins. Choose Same as each image under Page size and each page is made at the screenshot’s own size, 96 pixels to the inch, plus the margins, so nothing is scaled.',
    },
    {
      q: 'Is there a size limit for very long screenshots?',
      a: 'Each PNG can hold up to 40 million pixels, for example 1,000 by 40,000, because its pixels are unpacked in memory to be written. Larger ones are refused with a message; cut them into parts first. Up to 200 images can go in one PDF.',
    },
  ],
  accepts: {
    kinds: ['image/png'],
    minFiles: 1,
    action: 'Convert to PDF',
    intent: 'convert',
    relevance: 70,
    bestFor: ['image/png'],
    prefersMany: true,
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/images-to-pdf', values: { margin: 5 } },
});
