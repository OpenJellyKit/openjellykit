import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows beyond what the page grid says for itself. */
export const s = defineStrings('pdf/pdf-page-organizer', {
  emptyTitle: 'Drop PDFs to lay their pages out',
  emptyHint: 'Reorder, rotate, delete, duplicate and split the pages, then download the result.',
  makePdf: 'Make PDF',
  makeParts: (parts: number) => `Make ${parts} PDFs (ZIP)`,
  noPages: 'There are no pages left to save.',
  noPagesDetail: 'Restore a deleted page, or add another PDF.',
  unchanged: 'Nothing has changed yet.',
  unchangedDetail:
    'Move, rotate, delete or add a page first: saving now would give the file you started with.',
  noteOne: (pages: number) => `${pluralize(pages, 'page')} in one PDF.`,
  noteParts: (pages: number, parts: number) =>
    `${pluralize(pages, 'page')} in ${parts} PDFs, packed into a ZIP.`,
  suffix: 'organized',
  partSuffix: (part: string) => `part-${part}`,
  zipSuffix: 'parts',
});
