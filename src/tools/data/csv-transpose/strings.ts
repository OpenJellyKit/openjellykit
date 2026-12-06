import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-transpose', {
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',
  inputLabel: 'CSV',
  inputPlaceholder: 'Paste CSV here, or drop a file',
  resultLabel: 'Transposed',
  sample:
    'metric,Jan,Feb,Mar\n' +
    'visitors,1204,1388,1517\n' +
    'sign-ups,87,102,96\n' +
    '"revenue, €",4310.50,5022.00,4876.25',
  transposed: (rows: number, columns: number, outRows: number, outColumns: number) =>
    `${pluralize(rows, 'row')} × ${pluralize(columns, 'column')} became ${pluralize(outRows, 'row')} × ${pluralize(outColumns, 'column')}.`,
  padded: (count: number) =>
    `${pluralize(count, 'row')} had a different number of cells from the first; missing cells were left empty.`,
});
