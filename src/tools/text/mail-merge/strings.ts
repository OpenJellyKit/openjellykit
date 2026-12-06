import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/mail-merge', {
  delimiter: 'Data delimiter',
  auto: 'Detect',
  comma: 'Comma',
  semicolon: 'Semicolon',
  tab: 'Tab',
  pipe: 'Pipe',
  separator: 'Between letters',
  blankLine: 'Blank line',
  dashedLine: 'Dashed line',
  pageBreak: 'Page break',
  separatorHelp:
    'Used in the single combined file. A page break starts each letter on a new page when printed.',
  fileName: 'File names',
  fileNameHelp: 'For the zip. Use placeholders such as {{name}}; {{#}} is the row number.',
  template: 'Template',
  templateText: 'Template text',
  templatePlaceholder: 'Dear {{first_name}},\n\nYour order {{order}} ships on {{date}}.',
  data: 'Data',
  dataText: 'CSV data',
  dataPlaceholder: 'first_name,order,date\nAda,1042,3 March',
  openFiles: 'Open a template, a CSV file or both',
  openFilesHint: 'A .csv or .tsv file fills the data; a .txt or .md file fills the template.',
  loadSample: 'Load sample template and data',
  clear: 'Clear both',
  result: 'Merged letters',
  nothingYet: 'Nothing merged yet',
  nothingYetHint:
    'Write a template with {{placeholders}} and paste CSV data whose first row names the columns.',
  needTemplate: 'Write a template to fill in.',
  needData: 'Add CSV data with a header row and at least one row of values.',
  merged: (letters: number, placeholders: number) =>
    `${pluralize(letters, 'letter')} made, filling ${pluralize(placeholders, 'placeholder')} in each.`,
  noPlaceholders: 'The template has no {{placeholders}}, so every letter is the same.',
  previewOf: (shown: number, total: number) => `Showing the first ${shown} of ${total} letters.`,
  letterHeading: (row: number, name: string) => `Row ${row}: ${name}`,
  downloadCombined: 'Download as one file',
  downloadZip: 'Download as .zip',
  copyAll: 'Copy all',
  allLetters: 'all letters',
  emptyPlaceholder: 'A placeholder is empty.',
  emptyPlaceholderDetail: (line: number) =>
    `Line ${line} of the template has {{}} with no column name in it.`,
  noRows: 'The data has a header row but no rows of values.',
  tooManyRows: (max: string) =>
    `The data has more than ${max} rows, which is more than this tool merges at once.`,
  tooLarge: 'The merged letters would be too large to hold in this page.',
  tooLargeDetail: 'Split the data into smaller batches, or shorten the template.',
  emptyCells: (cells: number) =>
    `${pluralize(cells, 'placeholder')} had an empty value and no fallback, so ${cells === 1 ? 'it was' : 'they were'} left blank.`,
  fileRefused: (names: string) => `Could not read ${names} as text.`,
  sampleTemplate:
    'Dear {{first_name}},\n\nThank you for your order {{order}} of {{quantity}} × {{product}}. It will be ready for collection at our {{store | main}} store from {{date}}.\n\nIf you have any questions, reply to this message and quote your order number.\n\nKind regards,\nThe bookshop team',
  sampleData:
    'first_name,order,product,quantity,store,date\nAda,1042,Notebook (A5 dotted),3,Harbour Street,12 March\nGrace,1043,Fountain pen,1,,13 March\nAlan,1044,"Desk lamp, brass",2,Old Town,13 March\nKatherine,1045,Wall planner 2027,1,,14 March',
});
