import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-diff',
  category: 'data',
  title: 'CSV Diff',
  description:
    'Compare two versions of a CSV table by a key column and list the rows added, the rows removed and every changed cell.',
  intro:
    'When last month’s export and this month’s look almost the same, a line-by-line text diff is little help: one reordered row and everything seems to change. This tool matches rows by a key, such as an id column, so the order of rows and of columns does not matter, and reports exactly which rows appeared, which disappeared and which cells changed, with the value before and after.\n\nWith no key named, the tables are compared row by row. The full list of changes can be downloaded as a CSV report.',
  keywords: [
    'compare csv',
    'csv compare',
    'spreadsheet diff',
    'table changes',
    'data reconciliation',
    'what changed',
    'export comparison',
    'changed cells',
  ],
  related: [
    'data/csv-join',
    'text/text-diff',
    'data/json-diff',
    'data/csv-duplicate-rows',
    'data/csv-sort-filter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Both tables are read as RFC 4180 CSV, so quoted fields with commas and line breaks are understood. Each table’s delimiter is detected on its own unless you choose one.',
    'Rows are matched on the key columns. A key that appears on several rows is matched in the order the rows appear. Without a key, the first row is compared with the first row, and so on.',
    'Columns are matched by their header names, so a column that moved is still compared. Columns that exist in only one table are listed but not compared.',
    'Cells are compared as text, exactly, unless you choose to ignore case or the spaces around values. 1.0 and 1 count as different.',
  ],
  faq: [
    {
      q: 'Why does every row show as changed?',
      a: 'Probably no key was named, and a row was inserted near the top, so every later row is compared with its neighbour. Name the column that identifies a row, such as id, and rows are matched by it instead.',
    },
    {
      q: 'How many changes are shown?',
      a: 'All of them are counted. The table on the page shows the first 500; the downloaded report lists every one, with the change, the key, the column and the values before and after.',
    },
    {
      q: 'Can it compare tables whose columns are in a different order?',
      a: 'Yes. With a header row, columns are matched by name. Without one, they are matched by position.',
    },
    {
      q: 'How large can the tables be?',
      a: 'Up to 5 MB each. The comparison runs in the background in this browser tab; nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    minFiles: 2,
    maxFiles: 2,
    action: 'Compare',
    intent: 'inspect',
    relevance: 50,
  },
  produces: { kinds: ['text/csv'] },
  limits: { maxTextBytes: 5 * 1024 * 1024, maxInputBytes: 5 * 1024 * 1024 },
});
