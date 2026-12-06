import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-booklet', {
  sheet: 'Sheet size',
  letter: 'Letter',
  tabloid: 'Tabloid',
  fullSize: 'Two pages at full size',
  sheetHelp: 'The paper you print on. Pages are scaled to fit half of it.',
  binding: 'Binding',
  left: 'Left edge',
  right: 'Right edge',
  bindingHelp: 'Right edge for books read right to left.',
  gutter: 'Space at the fold',
  mm: 'mm',
  action: 'Make booklet',
  dropTitle: 'Drop a PDF here',
  reading: 'Reading PDF',
  placing: (done: number, total: number) => `Side ${done} of ${total}`,
  saving: 'Saving PDF',
  pageCount: (count: number) => pluralize(count, 'page'),
  suffix: 'booklet',
});
