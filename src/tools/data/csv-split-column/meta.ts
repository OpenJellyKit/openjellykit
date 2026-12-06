import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-split-column',
  category: 'data',
  title: 'CSV Split Column',
  description:
    'Split one CSV column into several, on a separator such as a space or dash, or at fixed character widths.',
  intro:
    'Break a full name into first and last name, a date into its parts, or a fixed-width code into its fields. Choose the column, then split it on a separator or at the widths you list, and get the CSV back with the new columns in place of the old one, or beside it.\n\nWith a limit on the number of parts, the last part keeps the rest of the text, so "Lars Erik Berg" split into two parts gives "Lars" and "Erik Berg". Rows with fewer parts get empty cells, so every row keeps the same number of columns.',
  keywords: [
    'text to columns',
    'separate column',
    'split names',
    'first and last name',
    'fixed width',
    'delimiter',
    'explode column',
    'spreadsheet',
  ],
  related: [
    'data/csv-merge-columns',
    'data/csv-sort-filter',
    'data/csv-missing-values',
    'data/csv-json-converter',
  ],
  howItWorks: [
    'The CSV is read according to RFC 4180, so quoted fields containing commas or line breaks are understood. The column can be named by its header or by its position, such as #2.',
    'The separator is matched exactly as typed, spaces included; \\t stands for a tab. With "At most this many parts" set to 0, the text is split at every separator.',
    'Fixed widths count characters, not bytes, so accented letters and emoji are never cut in half. Characters beyond the last width go into one more column.',
    'New columns are named after the original with a number (name_1, name_2), unless you list names of your own. The result keeps the input’s delimiter and quotes only what needs quoting.',
  ],
  faq: [
    {
      q: 'Can I split on a pattern, such as any amount of spaces?',
      a: 'No, the separator is matched exactly. Leaving "Trim spaces around parts" on removes stray spaces around each part, which covers most uneven spacing; a run of several separators still produces empty parts.',
    },
    {
      q: 'Why are some of the new cells empty?',
      a: 'Every row gets as many new columns as the row with the most parts. A row with fewer parts is filled out with empty cells, so the table stays rectangular.',
    },
    {
      q: 'Is there a limit?',
      a: 'The CSV can be up to 5 MB, and one split may make at most 500 new columns. A split that would make more is almost always on the wrong separator, so you are told instead.',
    },
  ],
  accepts: {
    kinds: ['text/csv'],
    maxFiles: 1,
    action: 'Split a column',
    intent: 'edit',
    relevance: 15,
    text: ['csv'],
  },
  produces: { kinds: ['text/csv'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
