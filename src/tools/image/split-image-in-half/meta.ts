import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'split-image-in-half',
  category: 'image',
  title: 'Split Image in Half',
  description:
    'Cut a picture down the middle into a left and a right half, each saved as its own file, or into a top and a bottom half with two rows.',
  intro:
    'Separate the two pages of a scanned book spread, cut a side-by-side comparison into its two photos, or turn one wide panorama into a two-slide carousel. This page starts with one row and two columns, so the cut runs straight down the centre and you get a left half and a right half.\n\nNothing is scaled: both halves keep the original height, and no pixel is lost or repeated. A PNG is saved again as PNG, which adds no compression loss, though a 16-bit PNG comes out with 8 bits per channel; a JPEG or WebP is saved again at high quality. For a top and bottom cut, set Rows to 2 and Columns to 1. Save all as ZIP saves both halves in one archive, and Show 2 files lists them to save one at a time.',
  keywords: [
    'cut photo in two',
    'half picture',
    'split scanned pages',
    'book spread splitter',
    'two slide carousel',
    'divide photo vertically',
    'left and right halves',
  ],
  faq: [
    {
      q: 'What happens when the width is an odd number of pixels?',
      a: 'A picture cannot be cut through the middle of a pixel, so the left half gets the extra column. A 1001 pixel wide image becomes a 501 pixel left half and a 500 pixel right half, with no pixel lost or repeated.',
    },
    {
      q: 'How do I split it into a top and a bottom half instead?',
      a: 'Set Rows to 2 and Columns to 1 before you split. The cut then runs across the middle, and the top half is saved first.',
    },
    {
      q: 'What are the two files called?',
      a: 'The original name with -01 and -02 added: -01 is the left half (or the top one) and -02 the right (or the bottom one). They keep the original format where this browser can write it, or are saved as PNG.',
    },
    {
      q: 'Is my picture uploaded to be cut?',
      a: 'No. It is decoded and cut on canvases in this browser tab, and both halves are made on your device.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Split in half',
    intent: 'organize',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'application/zip'] },
  preset: { of: 'image/image-splitter', values: { rows: 1, columns: 2 } },
});
