import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/html-table-generator', {
  data: 'Table data',
  dataHelp:
    'Paste from a spreadsheet or CSV file, or type rows one per line with cells separated by commas.',
  sample:
    'Plan,Price per month,Projects,Support\nStarter,$0,3,Community forum\nTeam,$12,Unlimited,"Email, next working day"\nBusiness,$49,Unlimited,Phone and email within 4 hours',
  delimiter: 'Cells separated by',
  auto: 'Detect',
  comma: 'Comma',
  semicolon: 'Semicolon',
  tab: 'Tab',
  pipe: 'Pipe',
  header: 'First row is a header',
  caption: 'Caption',
  captionHelp: 'A title shown above the table and read out by screen readers.',
  styling: 'Styling',
  plain: 'None',
  basic: 'Borders',
  striped: 'Borders and stripes',
  inline: 'Inline styles',
  inlineHelp: 'Put the styles on each element, for email and editors that remove <style> blocks.',
  previewTitle: 'Preview',
  previewLabel: (rows: number, columns: number) =>
    `Preview of a table with ${pluralize(rows, 'row')} and ${pluralize(columns, 'column')}`,
  html: 'HTML',
  empty: 'Enter some data to build a table.',
  truncated: (shown: number, total: number) =>
    `Only the first ${shown} of ${total} rows are used. Split larger tables into several.`,
  ragged: (columns: number) =>
    `Some rows have fewer cells than others; they are padded with empty cells to ${pluralize(columns, 'column')}.`,
  tooWide: (max: number) => `Only the first ${max} columns are used.`,
});
