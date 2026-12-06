import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/insert-blank-pdf-pages', {
  mode: 'Where to add blank pages',
  every: 'After every few pages',
  after: 'After chosen pages',
  before: 'Before chosen pages',
  pad: 'Pad the page count',
  interval: 'After every',
  intervalUnit: 'pages',
  pages: 'Pages',
  pagesHelp: 'Commas between groups, such as 1, 4-6. The words odd, even, all and last work too.',
  count: 'Blank pages each time',
  padTo: 'Make the page count a multiple of',
  padTwo: '2, for double-sided printing',
  padFour: '4, for booklets',
  action: 'Insert blank pages',
  dropTitle: 'Drop a PDF here',
  reading: 'Reading PDF',
  inserting: 'Adding blank pages',
  pageCount: (count: number) => pluralize(count, 'page'),
  countRange: (max: number) => `Blank pages each time must be a whole number from 1 to ${max}.`,
  intervalRange: (max: number) => `After every must be a whole number of pages from 1 to ${max}.`,
  intervalTooLong: (pages: number, interval: number) =>
    `This PDF has ${pluralize(pages, 'page')}, so there is no place for a blank page after every ${interval}. Choose ${pages} or fewer.`,
  tooLong: (total: number, max: number) =>
    `That would make ${total.toLocaleString('en')} pages; this tool makes up to ${max.toLocaleString('en')}.`,
  tooLongDetail: 'Add fewer blank pages, or space them further apart.',
  nothingToAdd: (pages: number, multiple: number) =>
    `This PDF already has ${pluralize(pages, 'page')}, a multiple of ${multiple}, so no blank page is needed.`,
  suffix: 'with-blanks',
});
