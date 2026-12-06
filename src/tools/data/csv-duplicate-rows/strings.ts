import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-duplicate-rows', {
  delimiter: 'Delimiter',
  detect: 'Detect automatically',
  comma: 'Comma ,',
  semicolon: 'Semicolon ;',
  tab: 'Tab',
  pipe: 'Pipe |',
  header: 'First row is a header',
  keyColumns: 'Compare columns',
  keyColumnsPlaceholder: 'All columns',
  keyColumnsHelp: 'Names or numbers, separated by commas. Leave empty to compare whole rows.',
  ignoreCase: 'Ignore upper and lower case',
  trim: 'Ignore spaces around values',
  output: 'Show',
  unique: 'File without duplicates',
  report: 'List of duplicates',
  inputLabel: 'Input',
  inputPlaceholder: 'Paste CSV here, or drop a CSV or TSV file',
  outputLabel: 'Result',
  countColumn: 'count',
  linesColumn: 'lines',
  columnName: (number: number) => `column ${number}`,
  noRows: 'There are no rows to check: the input has only blank lines.',
  headerOnly: 'There is only a header row, so there is nothing to compare.',
  unclosedQuote:
    'A quoted field is never closed, so the rest of the data would end up in one cell.',
  unclosedDetail: (line: number, column: number) =>
    `The quote opens on line ${line}, column ${column}. Add the closing quote and try again.`,
  none: (rows: number) => `No duplicates in ${pluralize(rows, 'row')}.`,
  found: (rows: number, extra: number, groups: number) =>
    `${formatNumber(extra)} of ${pluralize(rows, 'row')} ${extra === 1 ? 'repeats' : 'repeat'} an earlier row, in ${pluralize(groups, 'group')}.`,
  kept: (found: string, kept: number) => `${found} ${pluralize(kept, 'row')} kept.`,
  listed: (found: string) => `${found} Each group is listed once, with its count and lines.`,
  sample:
    'order_id,email,product,qty\n5001,maria@example.com,Notebook A5,2\n5002,Tom@Example.com,Pen set,1\n5003,maria@example.com,Notebook A5,2\n5004,lee@example.com,Desk mat,1\n5002,tom@example.com,Pen set,1\n5005,lee@example.com,Desk mat,3\n5003,maria@example.com,Notebook A5,2',
});
