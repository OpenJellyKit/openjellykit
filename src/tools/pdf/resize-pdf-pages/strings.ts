import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/resize-pdf-pages', {
  size: 'Paper size',
  a3: 'A3 (297 × 420 mm)',
  a4: 'A4 (210 × 297 mm)',
  a5: 'A5 (148 × 210 mm)',
  letter: 'Letter (8.5 × 11 in)',
  legal: 'Legal (8.5 × 14 in)',
  custom: 'Custom size',
  orientation: 'Orientation',
  match: 'Match each page',
  portrait: 'Portrait',
  landscape: 'Landscape',
  orientationHelp: 'Match each page keeps landscape pages landscape and portrait pages portrait.',
  width: 'Width',
  height: 'Height',
  unit: 'Unit',
  mm: 'mm',
  inches: 'in',
  enlarge: 'Enlarge smaller pages to fill',
  enlargeHelp: 'When off, pages already smaller than the paper keep their size and are centred.',
  action: 'Resize pages',
  zipName: 'resized-pdfs.zip',
  dropTitle: 'Drop PDFs here',
  reading: 'Reading PDF',
  resizing: 'Resizing pages',
  pageCount: (count: number) => pluralize(count, 'page'),
  suffix: 'resized',
});
