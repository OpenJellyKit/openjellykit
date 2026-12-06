import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/split-pdf-spreads', {
  order: 'Reading order',
  leftToRight: 'Left page first',
  rightToLeft: 'Right page first',
  orderHelp: 'Right page first suits books read right to left, such as Japanese or Arabic.',
  which: 'Pages to cut',
  wideOnly: 'Wider than tall',
  every: 'Every page',
  whichHelp: 'Wider than tall leaves single pages, such as a cover, whole.',
  cut: 'Cut at',
  cutHelp: 'Where the fold is, across the width of each spread. 50% is the middle.',
  action: 'Split spreads',
  zipName: 'split-spreads.zip',
  dropTitle: 'Drop scanned PDFs here',
  reading: 'Reading PDF',
  cutting: 'Cutting pages',
  pageCount: (count: number) => pluralize(count, 'page'),
  suffix: 'pages',
  nothingWide: 'No page in this PDF is wider than it is tall, so there is no spread to cut.',
  nothingWideDetail: 'To cut every page down the middle anyway, choose Every page.',
  cutRange: 'The cut must be between 10% and 90% of the width.',
});
