import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/markdown-table-generator', {
  delimiter: 'Columns separated by',
  auto: 'Detect',
  comma: 'Comma',
  semicolon: 'Semicolon',
  tab: 'Tab (spreadsheet paste)',
  pipe: 'Bar',
  header: 'First row is the header',
  align: 'Align columns',
  alignNone: 'Default',
  alignLeft: 'Left',
  alignCenter: 'Center',
  alignRight: 'Right',
  pretty: 'Line up the columns',
  prettyHelp: 'Pads cells with spaces so the table reads well as plain text.',
  inputLabel: 'CSV or cells copied from a spreadsheet',
  inputPlaceholder: 'Paste rows from a spreadsheet, or type comma-separated values',
  outputLabel: 'Markdown table',
  sample:
    'Planet,Moons,Day length (hours),Notes\nMercury,0,4222.6,Closest to the Sun\nEarth,1,24,"Home, for now"\nMars,2,24.7,Red dust | iron oxide\nJupiter,95,9.9,Largest planet\n',
  column: (number: number) => `Column ${number}`,
  made: (rows: number, columns: number) =>
    `A table of ${pluralize(rows, 'row')} and ${pluralize(columns, 'column')}.`,
  padded: (rows: number, columns: number) =>
    `${pluralize(rows, 'row')} had fewer cells than the widest row and ${rows === 1 ? 'was' : 'were'} filled out with empty cells to ${pluralize(columns, 'column')}.`,
  unclosedQuote:
    'A quoted cell is never closed, so the rest of the text would end up in that one cell.',
  unclosedDetail: (line: number, column: number) =>
    `The quote opens on line ${line}, column ${column}. Add the closing quote and try again.`,
  noRows: 'There are no rows to put in a table. Paste some values separated by commas or tabs.',
});
