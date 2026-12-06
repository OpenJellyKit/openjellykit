import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-merge-columns',
  category: 'data',
  title: 'CSV Merge Columns',
  description:
    'Combine two or more CSV columns into a new column, joined by a separator you choose, such as a full name or address.',
  intro:
    'Join first and last names into one name, street, city and postcode into one address line, or any set of columns into a key. Name the columns in the order you want them, pick the separator, and get the CSV back with the new column added.\n\nEmpty cells can be skipped so a missing middle name does not leave a double space, and the original columns can be kept or replaced. Quoting is handled properly, so a merged value that contains the delimiter stays in one cell.',
  keywords: [
    'combine columns',
    'join columns',
    'concatenate',
    'concat',
    'full name',
    'address line',
    'composite key',
    'spreadsheet',
  ],
  related: [
    'data/csv-split-column',
    'data/csv-sort-filter',
    'data/csv-json-converter',
    'data/csv-missing-values',
  ],
  howItWorks: [
    'The CSV is read according to RFC 4180, so quoted fields with commas and line breaks are understood, and the delimiter is detected automatically.',
    'Columns can be named by their header or by position: #1 is the first column. They are joined in the order you list them, which need not be their order in the file.',
    'Typing \\t in the separator joins with a tab and \\n with a line break; anything else is used exactly as typed, spaces included.',
    'The result is written with the same delimiter as the input, quoting only the cells that need it, so the file opens in a spreadsheet as before.',
  ],
  faq: [
    {
      q: 'What if a column name contains a comma?',
      a: 'Wrap it in double quotes in the list, for example "City, state", zip. You can also refer to a column by its position, such as #3.',
    },
    {
      q: 'What happens if the new name is already taken?',
      a: 'A number is added, so a second column called merged becomes merged_2. Existing columns are never renamed or overwritten.',
    },
    {
      q: 'How large a file can it handle?',
      a: 'Up to 5 MB of CSV, which is typically tens of thousands of rows. The file is read and written in your browser.',
    },
  ],
  accepts: {
    kinds: ['text/csv'],
    maxFiles: 1,
    action: 'Merge columns',
    intent: 'edit',
    relevance: 15,
    text: ['csv'],
  },
  produces: { kinds: ['text/csv'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
