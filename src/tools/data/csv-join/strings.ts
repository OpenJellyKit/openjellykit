import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-join', {
  how: 'Join type',
  howInner: 'Inner',
  howLeft: 'Left',
  howRight: 'Right',
  howFull: 'Full outer',
  howHelp:
    'Inner keeps matches only. Left keeps every left row, Right every right row, Full outer every row of both.',
  leftKey: 'Left key columns',
  leftKeyHelp:
    'Names or positions such as #2, separated by commas. Empty: the first column both tables share.',
  rightKey: 'Right key columns',
  rightKeyHelp: 'Empty: the same names as the left key.',
  keyPlaceholder: 'customer_id',
  matchCase: 'Match case',
  trim: 'Ignore spaces around keys',
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',
  header: 'First row is a header',

  left: 'Left table',
  right: 'Right table',
  leftCsv: 'Left CSV',
  rightCsv: 'Right CSV',
  pasteLeft: 'Paste the main table, such as orders',
  pasteRight: 'Paste the lookup table, such as customers',
  openFiles: 'Open two CSV files',
  openFilesHint: 'The first file fills the left table, the second the right.',
  loadSample: 'Load sample tables',
  swap: 'Swap the tables',
  clear: 'Clear both tables',
  result: 'Joined table',
  resultCsv: 'Joined CSV',
  nothingYet: 'Nothing to join yet',
  pasteBoth: 'Paste or open a table on each side to see them joined here.',
  joining: 'Joining…',
  joiningTables: 'Joining the tables',

  leftProblem: (message: string) => `Left table: ${message}`,
  rightProblem: (message: string) => `Right table: ${message}`,
  noSharedColumn:
    'The tables share no column name, so there is no key to guess. Name the key columns.',
  keyCountMismatch: (left: number, right: number) =>
    `The left key has ${pluralize(left, 'column')} but the right key has ${right}. Name the same number on each side.`,
  tooLarge: (limit: string) =>
    `The joined table would have more than ${limit} cells. Narrow the key so fewer rows match each other.`,
  tooLong: (megabytes: number) =>
    `The joined table would be more than ${megabytes} MB of text. Narrow the key so fewer rows match each other.`,
  summary: (output: number, matched: number, left: number) =>
    `${pluralize(output, 'row')} in the result; ${matched} of ${pluralize(left, 'left row')} found a match.`,
  unmatched: (left: number, right: number) =>
    `Without a match: ${pluralize(left, 'left row')}, ${pluralize(right, 'right row')}.`,
  duplicates: (keys: number) =>
    `${pluralize(keys, 'key')} in the right table ${keys === 1 ? 'appears' : 'appear'} on more than one row, so a left row can match several rows.`,

  sampleLeft:
    'order_id,customer_id,total,placed_on\n' +
    '1001,C-7,49.90,2026-03-02\n' +
    '1002,C-3,12.00,2026-03-02\n' +
    '1003,C-7,7.25,2026-03-04\n' +
    '1004,C-9,120.00,2026-03-05\n' +
    '1005,c-3 ,33.10,2026-03-06',
  sampleRight:
    'customer_id,name,city\n' +
    'C-3,Zoë Martín,Madrid\n' +
    'C-7,"Okafor, Avery",Lisbon\n' +
    'C-8,Mei Tanaka,Osaka',
});
