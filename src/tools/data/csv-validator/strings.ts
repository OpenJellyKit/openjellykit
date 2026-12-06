import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const DELIMITERS = { comma: 'Comma', semicolon: 'Semicolon', tab: 'Tab', pipe: 'Pipe' } as const;
const ENCODINGS = {
  'utf-8': 'UTF-8',
  'utf-16le': 'UTF-16 (little-endian)',
  'utf-16be': 'UTF-16 (big-endian)',
  text: 'Pasted text',
} as const;

export const s = defineStrings('data/csv-validator', {
  delimiter: 'Delimiter',
  detect: 'Detect automatically',
  comma: 'Comma ,',
  semicolon: 'Semicolon ;',
  tab: 'Tab',
  pipe: 'Pipe |',
  header: 'First row is a header',
  inputLabel: 'CSV',
  inputPlaceholder: 'Paste CSV here, or drop a CSV or TSV file',
  dropFile: 'Drop a CSV or TSV file',
  resultTitle: 'Validation',
  emptyHint: 'Paste CSV or open a file to check it for problems.',
  reading: 'Reading the file…',
  checking: 'Checking…',
  noRows: 'There is nothing to check: the input has only blank lines.',

  allClear: (rows: number, columns: number) =>
    `No problems found in ${pluralize(rows, 'row')} of ${pluralize(columns, 'column')}.`,
  problemsFound: (errors: number, warnings: number) =>
    errors && warnings
      ? `${pluralize(errors, 'error')} and ${pluralize(warnings, 'warning')} found.`
      : errors
        ? `${pluralize(errors, 'error')} found.`
        : `${pluralize(warnings, 'warning')} found.`,

  dataRows: 'Data rows',
  allRows: 'Rows',
  columns: 'Columns',
  delimiterFound: 'Delimiter',
  delimiterName: (name: keyof typeof DELIMITERS) => DELIMITERS[name],
  encoding: 'Encoding',
  encodingName: (name: keyof typeof ENCODINGS) => ENCODINGS[name],
  details: 'Details',
  lineEndings: 'Line endings',
  lineEndingCounts: (lf: number, crlf: number, cr: number) =>
    [
      lf ? `LF × ${formatNumber(lf)}` : '',
      crlf ? `CRLF × ${formatNumber(crlf)}` : '',
      cr ? `CR × ${formatNumber(cr)}` : '',
    ]
      .filter(Boolean)
      .join(', ') || 'None (one line)',
  byteOrderMark: 'Byte order mark',
  yes: 'Yes',
  no: 'No',
  blankLines: 'Blank lines',
  blankLinesHint: 'Blank lines are not rows; most programs skip them.',

  problems: 'Problems',
  line: 'Line',
  severity: 'Severity',
  problem: 'Problem',
  error: 'Error',
  warning: 'Warning',
  whole: 'Whole file',
  moreProblems: (shown: number, total: number) =>
    `Showing the first ${formatNumber(shown)} of ${formatNumber(total)} problems, in line order.`,

  unclosed: (column: number) =>
    `A quote opens at column ${column} and is never closed, so everything after it is read as one value.`,
  stray: (column: number) =>
    `Text follows a closing quote at column ${column}. Put the whole value inside the quotes.`,
  bare: (column: number) =>
    `A quote at column ${column} is inside a value that is not quoted. Quote the value and double the quote ("").`,
  fieldCount: (found: number, expected: number) =>
    `${pluralize(found, 'field')} instead of ${formatNumber(expected)}.`,
  blankHeader: (column: number) => `Column ${column} has no name in the header.`,
  duplicateHeader: (name: string, columns: number[]) =>
    `The name “${name}” is used by columns ${columns.join(', ')}.`,
  spacedHeader: (name: string, column: number) =>
    `The name of column ${column}, “${name}”, has spaces at its start or end.`,
  invalidUtf8: (count: number) =>
    `${pluralize(count, 'byte sequence')} in this file ${count === 1 ? 'is' : 'are'} not valid UTF-8; the first is on this line. The file may be in another encoding, such as Windows-1252.`,
  replacement: (count: number) =>
    `${pluralize(count, 'replacement character')} (�): text was lost when this data was last decoded.`,
  mojibake: (sample: string) =>
    `“${sample}” looks like UTF-8 text that was read with the wrong encoding.`,
  nul: 'Contains a NUL character, which many programs treat as the end of the text.',
  sample:
    'id,email,plan,email,signup_date\n1001,ana@example.com,pro,ana.work@example.com,2026-01-14\n1002,ben@example.com,free,,2026-01-15,extra\n1003,"chloe@example.com",team,,2026-01-17\n1004,dev@example.com,"pro" annual,,2026-01-20\n1005,eli@example.com,CafÃ© plan,,2026-01-21',
  mixedEndings:
    'Rows end with a mix of line-ending styles. Most programs cope, but some read the file as one long line.',
});
