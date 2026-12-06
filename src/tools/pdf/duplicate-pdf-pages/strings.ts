import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/duplicate-pdf-pages', {
  pages: 'Pages to duplicate',
  pagesHelp: 'Commas between groups, such as 1, 4-6. The words odd, even, all and last work too.',
  copies: 'Extra copies of each',
  placement: 'Put the copies',
  after: 'Right after each page',
  end: 'At the end',
  action: 'Duplicate pages',
  dropTitle: 'Drop a PDF here',
  reading: 'Reading PDF',
  copying: 'Copying pages',
  pageCount: (count: number) => pluralize(count, 'page'),
  copiesRange: (max: number) => `Extra copies must be a whole number from 1 to ${max}.`,
  tooLong: (total: number, max: number) =>
    `That would make ${total.toLocaleString('en')} pages; this tool makes up to ${max.toLocaleString('en')}.`,
  tooLongDetail: 'Choose fewer pages or fewer copies.',
  suffix: 'duplicated',
});
