import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/grayscale-pdf', {
  method: 'Method',
  keepText: 'Keep text',
  images: 'Redraw as images',
  methodHelp:
    'Keep text adds a gray layer over each page and leaves text selectable. Redraw as images grays everything, comments included, but flattens the text.',
  resolution: 'Resolution',
  dpi100: '100 DPI (smallest)',
  dpi150: '150 DPI (screen)',
  dpi200: '200 DPI (sharp)',
  dpi300: '300 DPI (print)',
  action: 'Make grayscale',
  dropTitle: 'Drop PDFs to turn gray',
  dropHint: 'Color pages come out in shades of gray.',
  zipName: 'grayscale-pdfs.zip',
  reading: 'Reading the PDF',
  loading: 'Loading the PDF engine',
  pageOf: (page: number, pages: number) => `Graying page ${page} of ${pages}`,
  saving: 'Writing the new PDF',
});
