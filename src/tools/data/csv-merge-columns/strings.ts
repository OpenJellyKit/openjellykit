import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-merge-columns', {
  columns: 'Columns to merge',
  columnsHelp: 'Names or positions such as #2, in order, separated by commas.',
  separator: 'Join with',
  separatorHelp: 'Type \\t for a tab.',
  name: 'New column name',
  defaultName: 'merged',
  skipEmpty: 'Skip empty values',
  skipEmptyHelp: 'Avoids doubled separators where a cell is blank.',
  trim: 'Trim spaces around values',
  keep: 'Keep the original columns',
  position: 'Put the new column',
  positionEnd: 'At the end',
  positionStart: 'Where the first one was',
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
    'first_name,last_name,street,city,postcode\n' +
    'Avery,Okafor,12 Rua Augusta,Lisbon,1100-053\n' +
    'Mei,Tanaka,,Osaka,530-0001\n' +
    'Lars,"Berg, Jr.",Karl Johans gate 1,Oslo,0154\n' +
    'Zoë,Martín,Calle Mayor 5,Madrid,28013',
  needTwo: 'Choose at least two columns to merge.',
  merged: (columns: number, rows: number) =>
    `${pluralize(columns, 'column')} merged in ${pluralize(rows, 'row')}.`,
});
