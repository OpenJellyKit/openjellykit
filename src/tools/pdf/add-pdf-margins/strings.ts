import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/add-pdf-margins', {
  unit: 'Unit',
  mm: 'mm',
  inches: 'in',
  points: 'pt',
  top: 'Top',
  right: 'Right',
  bottom: 'Bottom',
  left: 'Left',
  mirror: 'Swap left and right on even pages',
  mirrorHelp:
    'For double-sided printing: the left margin stays on the binding side of every sheet.',
  nothingToAdd: 'Enter a margin for at least one side.',
  action: 'Add margins',
  zipName: 'pdfs-with-margins.zip',
  dropTitle: 'Drop PDFs here',
  reading: 'Reading PDF',
  adding: 'Adding margins',
  pageCount: (count: number) => pluralize(count, 'page'),
  suffix: 'margins',
});
