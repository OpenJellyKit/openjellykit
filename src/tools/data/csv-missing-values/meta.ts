import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-missing-values',
  category: 'data',
  title: 'CSV Missing Values Finder',
  description:
    'See how many cells are empty in each column of a CSV, which rows they are in, and where in the file the gaps cluster.',
  intro:
    'Before you analyse or import a data set, find out how complete it is. Paste a CSV or open a file and get the number and share of empty cells in every column, the first rows where each column has a gap, how many rows are complete, and how the gaps are spread through the file from top to bottom.\n\nCells of nothing but spaces count as empty by default, and common placeholders such as N/A, null and a lone dash can be counted as missing too. The file is read in your browser and never uploaded.',
  keywords: [
    'empty cells',
    'blank cells',
    'null values',
    'nan',
    'data quality',
    'completeness',
    'data profiling',
    'gaps',
  ],
  related: [
    'data/csv-sort-filter',
    'data/csv-analyzer',
    'data/csv-cleaner',
    'data/csv-validator',
    'data/csv-json-converter',
  ],
  howItWorks: [
    'The CSV is read according to RFC 4180, with the delimiter detected automatically. Blank and repeated column names are numbered so every column is reported.',
    'A cell is missing when it is empty, or holds only spaces (unless you turn that off). With placeholders on, NA, N/A, null, none, nan, - and ? count as missing too, in any case.',
    'A row with fewer fields than the header is counted as having empty cells where its fields are missing, and you are told how many such rows there were.',
    'Row numbers count records, with the header as row 1. Blank lines are skipped and not numbered, and a quoted cell that spans lines is one record. The file is cut into ten stretches of rows to show whether the gaps are spread out or bunched together.',
  ],
  faq: [
    {
      q: 'Why does a file with one column show fewer rows than I expect?',
      a: 'In a CSV with a single column, an empty value is a blank line, and blank lines are skipped as they carry no record. Files with two or more columns are counted exactly.',
    },
    {
      q: 'Is "0" or "false" counted as missing?',
      a: 'No. Only empty cells, cells of spaces, and (when you turn it on) the listed placeholders are counted. A zero is a value.',
    },
    {
      q: 'Is there a chart of where the gaps are?',
      a: 'Not yet; the spread through the file is shown as a table of ten stretches of rows, with the count and share of empty cells in each.',
    },
    {
      q: 'How large a file can it check?',
      a: 'Up to 10 MB, which is typically a few hundred thousand cells or more. Very wide files list their first 300 columns in the table, while the totals count every column.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Find empty cells',
    intent: 'inspect',
    relevance: 25,
    text: ['csv'],
  },
  limits: { maxTextBytes: 10 * 1024 * 1024, maxInputBytes: 10 * 1024 * 1024 },
});
