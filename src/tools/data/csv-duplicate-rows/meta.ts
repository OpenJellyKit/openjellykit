import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-duplicate-rows',
  category: 'data',
  title: 'CSV Duplicate Row Finder',
  description:
    'Find rows that repeat in a CSV file, by whole row or by chosen key columns, and download the file without them.',
  intro:
    'Merged exports, repeated imports and copy-and-paste mistakes leave the same record in a file twice. This tool finds those rows. Compare whole rows, or only the columns that identify a record, such as an email address or an order number, optionally ignoring case and surrounding spaces.\n\nYou get either the file with every repeat removed (the first occurrence of each row is kept, in its original order) or a list of the duplicated rows with how often each occurs and on which lines.',
  keywords: [
    'remove duplicates',
    'dedupe',
    'deduplicate',
    'unique rows',
    'duplicate records',
    'distinct',
    'find repeats',
    'duplicate emails',
  ],
  related: [
    'data/csv-cleaner',
    'data/csv-validator',
    'data/csv-formatter',
    'data/csv-sort-filter',
    'data/csv-json-converter',
  ],
  howItWorks: [
    'The CSV is read with its separator detected among comma, semicolon, tab and pipe. With "First row is a header" on, the first row is kept as it is and never compared.',
    'Each row gets a key: the values of the columns you name, or of every column. Spaces around values and differences of case are ignored when you ask, and accented letters compare equal however they were typed.',
    'The first row with each key is kept; later rows with the same key are counted as duplicates. Kept rows are written back with their original values, separator and order.',
    'The list of duplicates has one line per repeated key: how many times it occurs, the line numbers where it does, and the values from its first occurrence.',
  ],
  faq: [
    {
      q: 'Which copy of a duplicate is kept?',
      a: 'The first one, in file order. If you want to keep the latest record instead, sort the file so that newer rows come first, then remove duplicates.',
    },
    {
      q: 'How do I find duplicates by one column, such as email?',
      a: 'Type the column name, email, under "Compare columns". You can list several names or column numbers separated by commas; rows match when all of those values match.',
    },
    {
      q: 'Are "Ann@example.com" and "ann@example.com" duplicates?',
      a: 'Only with "Ignore upper and lower case" turned on. By default values must match exactly, apart from spaces at their start or end.',
    },
    {
      q: 'How large a file can it handle?',
      a: 'Up to 10 MB of text, which is enough for a few hundred thousand short rows. Nothing is uploaded; the comparison runs in your browser.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Find duplicate rows',
    intent: 'inspect',
    relevance: 40,
    text: ['csv'],
  },
  produces: { kinds: ['text/csv', 'text/tab-separated-values'] },
  limits: { maxTextBytes: 10 * 1024 * 1024 },
});
