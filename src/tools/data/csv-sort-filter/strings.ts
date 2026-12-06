import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-sort-filter', {
  sort: 'Sort by',
  sortHelp:
    'Columns separated by commas, each optionally followed by desc. Example: city, total desc',
  sortPlaceholder: 'city, total desc',
  filters: 'Keep rows where',
  filtersHelp:
    'One condition per line: column, operator, value. Operators: = != > >= < <= contains, not contains, starts with, ends with, is empty, is not empty.',
  filtersPlaceholder: 'total >= 100\ncity contains o',
  match: 'Rows must match',
  matchAll: 'Every condition',
  matchAny: 'Any condition',
  caseSensitive: 'Match case',
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',
  header: 'First row is a header',
  inputLabel: 'CSV',
  inputPlaceholder: 'Paste CSV here, or drop a file',
  resultLabel: 'Result',
  sample:
    'order_id,customer,city,total,placed_on\n' +
    '1001,Avery Okafor,Lisbon,128.40,2026-03-02\n' +
    '1002,Mei Tanaka,Osaka,59.00,2026-03-02\n' +
    '1003,Lars Berg,Oslo,240.15,2026-03-04\n' +
    '1004,Zoë Martín,Madrid,12.00,2026-03-05\n' +
    '1005,Ama Mensah,Accra,310.00,2026-03-05\n' +
    '1006,Sofia Rossi,Lisbon,87.25,2026-03-06',
  noOperator: (line: number, text: string) =>
    `Line ${line} of the conditions, “${text}”, has no operator this tool knows.`,
  operatorsAre:
    'Use one of = != > >= < <= contains, not contains, starts with, ends with, is empty, is not empty.',
  noValue: (line: number, operator: string) =>
    `Line ${line} of the conditions needs a value after “${operator}”.`,
  onLine: (line: number, message: string) => `Line ${line} of the conditions: ${message}`,
  kept: (kept: number, total: number) => `Kept ${kept} of ${pluralize(total, 'row')}.`,
  sorted: (columns: number) => `Sorted by ${pluralize(columns, 'column')}.`,
});
