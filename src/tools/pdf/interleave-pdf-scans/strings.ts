import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/interleave-pdf-scans', {
  reverseBacks: 'Backs were scanned last page first',
  reverseBacksHelp:
    'Usual when you turn the whole stack over to scan the second side. Turn off if the backs file starts with the back of page 1.',
  action: 'Interleave',
  dropTitle: 'Drop the fronts PDF, then the backs PDF',
  dropHint: 'The first file in the list is used as the fronts. Reorder the list to swap them.',
  reading: (name: string) => `Reading ${name}`,
  weaving: 'Weaving pages together',
  pageCount: (count: number) => pluralize(count, 'page'),
  needTwo: 'Add two PDFs: the fronts first, then the backs.',
  suffix: 'interleaved',
});
