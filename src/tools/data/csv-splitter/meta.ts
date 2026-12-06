import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-splitter',
  category: 'data',
  title: 'CSV Splitter',
  description:
    'Split a large CSV file into smaller files by row count or by the value of a column, with the header row copied into each part.',
  intro:
    'Some systems accept only so many rows per import, and some files are simply too big to open in a spreadsheet. This tool cuts a CSV into parts of the size you choose, such as 1,000 rows each, and repeats the header at the top of every part so each one stands on its own.\n\nOr split by a column instead: one file per region, per customer or per month, named after the value. The file is read in pieces, so large exports are fine, and the parts download together as a zip.',
  keywords: [
    'split csv file',
    'break up csv',
    'chunk csv',
    'divide csv',
    'csv into multiple files',
    'large csv',
    'split by column',
    'row limit',
  ],
  related: [
    'data/csv-sort-filter',
    'data/csv-random-sample',
    'data/csv-join',
    'data/csv-split-column',
    'files/zip-maker',
  ],
  howItWorks: [
    'The file is read a megabyte at a time, so the page stays responsive. The delimiter and line ending are detected from the start of the file unless you choose a delimiter.',
    'Quoted fields are understood, so a cell holding a comma or a line break is never cut in half. Blank lines are skipped.',
    'Splitting by a column puts each different value in its own file, in the order values first appear. Spaces around a value are ignored; upper and lower case count as different values.',
    'Each part keeps the delimiter and line ending of the original. Cells are quoted only where they must be, so quotes the original used where not needed are dropped.',
  ],
  faq: [
    {
      q: 'How big a file can it split?',
      a: 'Up to 200 MB. Files over 50 MB work but take a while, as everything happens in this browser tab and nothing is uploaded.',
    },
    {
      q: 'Is there a limit on the number of parts?',
      a: 'Yes, 1,000. If a setting would make more, you are asked to choose more rows per file or a column with fewer different values.',
    },
    {
      q: 'What are the files called?',
      a: 'After the original: sales-part-001.csv, sales-part-002.csv and so on, or sales-Oslo.csv when splitting by a column. Characters not allowed in file names become underscores, and rows with an empty value go to a file ending in -blank.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Split',
    intent: 'organize',
    relevance: 40,
    boostWhen: ['large'],
  },
  produces: { kinds: ['text/csv', 'text/tab-separated-values', 'application/zip'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
