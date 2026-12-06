import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-formatter', {
  delimiter: 'Delimiter',
  detect: 'Detect automatically',
  comma: 'Comma ,',
  semicolon: 'Semicolon ;',
  tab: 'Tab',
  pipe: 'Pipe |',
  quoting: 'Quotes',
  quoteMinimal: 'Only where needed',
  quoteAll: 'Every field',
  trim: 'Trim spaces around values',
  rowLength: 'Uneven rows',
  rowPad: 'Pad to the longest row',
  rowFit: 'Fit to the first row',
  rowKeep: 'Leave as they are',
  rowLengthHelp: 'Fitting to the first row removes any extra fields from longer rows.',
  lineEnding: 'Line endings',
  lf: 'LF (Unix, macOS)',
  crlf: 'CRLF (Windows)',
  inputLabel: 'Input',
  inputPlaceholder: 'Paste CSV here, or drop a CSV or TSV file',
  outputLabel: 'Tidied CSV',
  noRows: 'There are no rows to tidy: the input has only blank lines.',
  unclosedQuote:
    'A quoted field is never closed, so the rest of the data would end up in one cell.',
  unclosedDetail: (line: number, column: number) =>
    `The quote opens on line ${line}, column ${column}. Add the closing quote and try again.`,
  tidied: (rows: number, columns: number) =>
    `${pluralize(rows, 'row')} of up to ${pluralize(columns, 'field')} tidied.`,
  padded: (rows: number) => `${pluralize(rows, 'short row')} padded with empty fields.`,
  cut: (rows: number, cells: number) =>
    `${pluralize(rows, 'long row')} cut to the first row's length, removing ${pluralize(cells, 'non-empty value')}.`,
  cutEmpty: (rows: number) =>
    `${pluralize(rows, 'long row')} cut to the first row's length; only empty fields were removed.`,
  trimmed: (cells: number) => `${pluralize(cells, 'value')} trimmed.`,
  blankLines: (lines: number) => `${pluralize(lines, 'blank line')} removed.`,
  quoteFaults: (count: number, line: number) =>
    `${pluralize(count, 'misplaced quote')} kept as ordinary ${count === 1 ? 'character' : 'characters'}; the first is on line ${line}.`,
  sentences: (parts: string[]) => parts.join(' '),
  sample:
    'sku , name , price,stock\r\nA-100,  "Desk lamp" ,24.90 , 12\n\nA-101,"Shelf, oak",89.00\r\nA-102,Cable "USB-C",9.50,140,clearance\n"A-103","Chair",59,8',
});
