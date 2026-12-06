import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows beyond what the page grid says for itself. */
export const s = defineStrings('pdf/reorder-pdf-pages', {
  emptyTitle: 'Drop a PDF to put its pages in a new order',
  emptyHint: 'Drag the pages where they belong, or move them with the keyboard, then download.',
  makePdf: 'Make PDF',
  unchanged: 'The pages are still in their original order.',
  unchangedDetail:
    'Drag a page to a new place, or pick it up with Enter and move it with the arrow keys.',
  newOrder: (order: string) => `New order: ${order}`,
  newOrderLong: (order: string, pages: number) =>
    `New order: ${order}, and so on through ${pluralize(pages, 'page')}`,
  suffix: 'reordered',
});
