import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-cleaner',
  category: 'data',
  title: 'CSV Cleaner',
  description:
    'Clean up CSV data in one pass: trim values, drop empty and duplicate rows, rename, remove or split columns, fix case and numbers.',
  intro:
    'Data from forms, exports and spreadsheets rarely arrives ready to import. Names are in the wrong case, there are spaces around values, empty rows, repeated records, columns you do not need and amounts written as "1,240.50". Choose the steps you want and this tool applies them all at once, with the result updating as you go.\n\nEach step names its columns by their original header or number, and the summary under the result counts what every step changed, so nothing happens without your knowing.',
  keywords: [
    'clean csv',
    'tidy data',
    'data cleaning',
    'remove empty rows',
    'rename columns',
    'drop columns',
    'split column',
    'title case',
    'thousands separator',
    'fill blanks',
  ],
  related: [
    'data/csv-formatter',
    'data/csv-duplicate-rows',
    'data/csv-validator',
    'data/csv-split-column',
    'data/csv-missing-values',
    'data/csv-sort-filter',
  ],
  howItWorks: [
    'The CSV is read with its separator detected among comma, semicolon, tab and pipe, and is written back with the same separator and correct quoting.',
    'Steps run in a fixed order: trim and collapse spaces, remove empty rows, then for each value change case, clean numbers, split the chosen column and fill what is empty. Duplicate rows are removed last, so rows that only differed in spacing or case count as the same.',
    'Columns are named by their header or by number, both as they are in the original file, so renaming one column does not change how you refer to it in another step.',
    'Number cleaning removes thousands separators (commas, dots, spaces or apostrophes, in groups of three) and writes a dot as the decimal point. A value that is not a number written that way is left exactly as it was and counted in the summary.',
  ],
  faq: [
    {
      q: 'Will number cleaning ever change a value?',
      a: 'Only its separators. Digits are copied, never rounded. A value whose grouping is ambiguous, such as 1,5 when you have said numbers use a decimal point, is left alone and reported, because it might mean one and a half.',
    },
    {
      q: 'How do I split a full name into first and last name?',
      a: 'Type the column name under "Split column", keep "Space" and two parts. The first word goes into name_1 and everything after it into name_2, so "Mary Ann Smith" becomes "Mary" and "Ann Smith".',
    },
    {
      q: 'Which duplicate is kept?',
      a: 'The first one in the file. For more control, such as comparing only an email column, use the CSV Duplicate Row Finder.',
    },
    {
      q: 'How large a file can it clean?',
      a: 'Up to 10 MB of text. Every step runs in your browser and the data is not uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Clean up',
    intent: 'edit',
    relevance: 60,
    text: ['csv'],
  },
  produces: { kinds: ['text/csv', 'text/tab-separated-values'] },
  limits: { maxTextBytes: 10 * 1024 * 1024 },
});
