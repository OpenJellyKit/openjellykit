import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-diff', {
  key: 'Key columns',
  keyHelp:
    'The columns that identify a row, such as id. Names or positions such as #2, separated by commas. Empty: compare row by row.',
  keyPlaceholder: 'id',
  ignoreCase: 'Ignore case',
  trim: 'Ignore spaces around values',
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',
  header: 'First row is a header',

  before: 'Before',
  after: 'After',
  beforeCsv: 'Original CSV',
  afterCsv: 'Changed CSV',
  pasteBefore: 'Paste the original table',
  pasteAfter: 'Paste the changed table',
  openFiles: 'Open two CSV files',
  openFilesHint: 'The first file is the original, the second the changed one.',
  loadSample: 'Load sample tables',
  swap: 'Swap the tables',
  clear: 'Clear both tables',
  differences: 'Differences',
  nothingYet: 'Nothing to compare yet',
  pasteBoth: 'Paste or open the original table and the changed one.',
  comparing: 'Comparing…',
  comparingTables: 'Comparing the tables',
  downloadReport: 'Download report',

  beforeProblem: (message: string) => `Original table: ${message}`,
  afterProblem: (message: string) => `Changed table: ${message}`,
  keyMissingAfter: (name: string) =>
    `The changed table has no column called “${name}”, so rows cannot be matched by it.`,

  identical: 'No differences: every row and every compared cell is the same.',
  found: (count: number) => `${pluralize(count, 'difference')} found.`,
  addedRows: 'Rows added',
  removedRows: 'Rows removed',
  changedRows: 'Rows changed',
  unchangedRows: 'Rows unchanged',
  changedCells: (count: number) => pluralize(count, 'cell') + ' changed',
  columnsTitle: 'Columns',
  addedColumns: 'Only in the changed table',
  removedColumns: 'Only in the original table',
  columnsNotCompared: 'Columns found in only one table are listed here and not compared.',
  changesTitle: 'Changes',
  colChange: 'Change',
  colKey: 'Key',
  colColumn: 'Column',
  colBefore: 'Before',
  colAfter: 'After',
  kindAdded: 'Added',
  kindRemoved: 'Removed',
  kindChanged: 'Changed',
  rowNumber: (row: number) => `Row ${row}`,
  firstShown: (shown: number, total: number) =>
    `The table shows the first ${shown} of ${total} changes. The downloaded report has them all.`,
  duplicateKeys: (keys: number) =>
    `${pluralize(keys, 'key')} ${keys === 1 ? 'appears' : 'appear'} on more than one row; such rows are paired in the order they appear.`,
  reportChange: 'change',
  reportKey: 'key',
  reportColumn: 'column',
  reportBefore: 'before',
  reportAfter: 'after',

  sampleBefore:
    'id,name,email,plan\n' +
    '1,Avery Okafor,avery@example.com,Pro\n' +
    '2,Mei Tanaka,mei@example.com,Free\n' +
    '3,Lars Berg,lars@example.com,Pro\n' +
    '4,Zoë Martín,zoe@example.com,Team',
  sampleAfter:
    'id,name,email,plan\n' +
    '1,Avery Okafor,avery@example.org,Pro\n' +
    '2,Mei Tanaka,mei@example.com,Pro\n' +
    '4,Zoë Martín,zoe@example.com,Team\n' +
    '5,"Nkosi, Thabo",thabo@example.com,Free',
});
