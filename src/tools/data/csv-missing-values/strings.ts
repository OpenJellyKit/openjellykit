import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-missing-values', {
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',
  header: 'First row is a header',
  blankIsEmpty: 'Count cells of only spaces as empty',
  placeholders: 'Count placeholders as missing',
  placeholdersHelp: 'NA, N/A, null, none, nan, - and ? (any case).',
  inputLabel: 'CSV',
  inputPlaceholder: 'Paste CSV here',
  dropTitle: 'Drop a CSV or TSV file',
  resultTitle: 'Missing values',
  emptyHint: 'Paste a CSV or open a file to see where its empty cells are.',
  sample:
    'id,name,email,phone,city,signed_up\n' +
    '1,Avery Okafor,avery@example.com,,Lisbon,2025-11-03\n' +
    '2,Mei Tanaka,,+81 6 1234 5678,Osaka,2026-01-17\n' +
    '3,Lars Berg,lars@example.net,,,2026-02-09\n' +
    '4,Zoë Martín,zoe@example.com,+34 91 123 4567,Madrid,\n' +
    '5,Ama Mensah,ama@example.org,N/A,Accra,2026-03-01\n' +
    '6, ,sofia@example.com,,Rome,2026-03-02',
  noneMissing: (rows: number) => `No empty cells in ${pluralize(rows, 'row')}.`,
  someMissing: (cells: number, columns: number, total: number) =>
    `${pluralize(cells, 'empty cell')} in ${columns} of ${pluralize(total, 'column')}.`,
  noRows: 'The file has a header but no rows below it.',
  rows: 'Rows',
  columns: 'Columns',
  emptyCells: 'Empty cells',
  completeRows: 'Complete rows',
  filled: 'Filled',
  percent: (value: number) => `${formatNumber(value, 1)}%`,
  ofCells: (cells: number) => `of ${formatNumber(cells)} cells`,
  byColumn: 'By column',
  column: 'Column',
  empty: 'Empty',
  emptyShare: '% empty',
  firstRows: 'First rows with a gap',
  more: (shown: string, rest: number) => `${shown} and ${formatNumber(rest)} more`,
  bySection: 'Through the file',
  section: 'Rows',
  range: (from: number, to: number) => `${formatNumber(from)}–${formatNumber(to)}`,
  columnsCut: (shown: number, total: number) =>
    `The table lists the first ${formatNumber(shown)} of ${formatNumber(total)} columns; the totals above count them all.`,
  rowNumbers:
    'Row numbers count records, with the header as row 1. Blank lines are skipped, so after one the numbers run behind the file’s line numbers.',
  ragged: (rows: number) =>
    `${pluralize(rows, 'row')} had fewer or more fields than the header; missing fields are counted as empty.`,
});
