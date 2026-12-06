import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-splitter', {
  mode: 'Split',
  modeRows: 'Every N rows',
  modeColumn: 'By a column’s value',
  rows: 'Rows per file',
  rowsHelp: 'Data rows in each file, not counting the header.',
  column: 'Column',
  columnHelp: 'A name, or a position such as #2. Each different value gets its own file.',
  columnPlaceholder: 'region',
  header: 'First row is a header',
  headerHelp: 'The header is repeated at the top of every file.',
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',

  action: 'Split CSV',
  dropTitle: 'Drop a CSV file to split',
  dropHint: 'Large files are read in pieces; the header row is copied to every part.',
  reading: 'Reading…',
  readPercent: (percent: number) => `Read ${percent}%`,
  /** File-name part for rows whose column is empty. */
  blankName: 'blank',

  noRows: 'There are no data rows to split.',
  tooManyParts: (limit: number) =>
    `That would make more than ${limit} files. Choose more rows per file, or a column with fewer different values.`,
  quotingProblem: (row: number) =>
    `This CSV has a quoting problem near row ${row}: a quoted field never ends.`,
  rowsOfFiles: (rows: number, files: number) =>
    `${pluralize(rows, 'row')} in ${pluralize(files, 'file')}`,
});
