import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows beyond what the page grid says for itself. */
export const s = defineStrings('pdf/delete-pdf-pages', {
  emptyTitle: 'Drop a PDF to pick the pages to delete',
  emptyHint: 'Tap the pages you do not want, or type their numbers, then download the rest.',
  makePdf: 'Make PDF',
  nothingMarked: 'No page is marked for deletion yet.',
  nothingMarkedDetail: 'Tap the pages to delete, or type their numbers above the grid.',
  everythingMarked: 'Every page is marked for deletion.',
  everythingMarkedDetail: 'A PDF needs at least one page. Tap a page to keep it.',
  note: (deleted: number, kept: number) =>
    `${pluralize(deleted, 'page')} will be deleted, ${kept} kept.`,
  suffix: 'pages-deleted',
});
