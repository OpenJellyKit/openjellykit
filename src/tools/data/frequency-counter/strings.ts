import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/frequency-counter', {
  split: 'Count',
  splitLines: 'Each line',
  splitWords: 'Each word',
  splitComma: 'Comma-separated values',
  splitColumn: 'A CSV column',
  column: 'Column',
  columnHelp: 'A name, or a position such as #2.',
  columnPlaceholder: 'city',
  header: 'First row is a header',
  ignoreCase: 'Ignore case',
  trim: 'Ignore spaces around values',
  skipBlank: 'Skip empty values',
  sort: 'Order',
  sortCount: 'Most frequent first',
  sortValue: 'A to Z',

  inputLabel: 'List',
  inputPlaceholder: 'Paste a list, one value per line, or any text',
  dropFile: 'Or drop a text or CSV file',
  dropHint: 'Up to 5 MB. It is read in this browser tab.',
  resultTitle: 'Frequencies',
  emptyHint: 'Paste a list to see how often each value appears.',
  readingFile: 'Reading the file…',
  counting: 'Counting…',

  noValues: 'There are no values to count.',
  summary: (total: number, distinct: number) =>
    `${pluralize(total, 'value')} counted, ${formatNumber(distinct)} different.`,
  total: 'Values',
  distinct: 'Different values',
  once: 'Appear once',
  top: 'Most frequent',
  topHint: (count: number) => `${pluralize(count, 'time')}`,
  colValue: 'Value',
  colCount: 'Count',
  colPercent: 'Share',
  colCumulative: 'Cumulative',
  percent: (value: number) => `${formatNumber(value, 2)}%`,
  blankValue: '(empty)',
  tableTitle: 'Frequency table',
  csvTitle: 'As CSV',
  firstShown: (shown: number, total: number) =>
    `The table shows the first ${formatNumber(shown)} of ${formatNumber(total)} different values.`,
  csvCut: (shown: number, total: number) =>
    `The CSV holds the first ${formatNumber(shown)} of ${formatNumber(total)} different values.`,
  caseNote: 'With case ignored, each value is shown as it was first written.',
  csvValue: 'value',
  csvCount: 'count',
  csvPercent: 'percent',

  sample:
    'Lisbon\nOsaka\nlisbon\nMadrid\nOsaka\nLisbon\nOslo\nMadrid\nLisbon\nZürich\nOsaka\n\nMadrid\nLisbon',
});
