import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-delimiter-converter',
  category: 'data',
  title: 'CSV Delimiter Converter',
  description:
    'Rewrite delimited data with a different separator (comma, semicolon, tab or pipe), quoting fields correctly.',
  intro:
    'Spreadsheet programs set to European regional settings save "CSV" with semicolons, databases often export tabs, and some systems expect pipes. This tool reads data in any of those four separators and writes it out in another, without breaking fields that contain the new separator.\n\nIt reads the data properly instead of swapping characters, so a quoted cell such as "Smith, Jane" stays one cell, and any cell that would be misread under the new separator is quoted. Values are copied exactly: numbers like 8,49 are not reformatted.',
  keywords: [
    'semicolon to comma',
    'comma to semicolon',
    'change separator',
    'pipe delimited',
    'tab separated',
    'european csv',
    'excel csv semicolon',
    'field separator',
  ],
  related: [
    'data/csv-to-tsv',
    'data/tsv-to-csv',
    'data/csv-formatter',
    'data/csv-validator',
    'data/csv-json-converter',
  ],
  howItWorks: [
    'The input is read as RFC 4180 delimited text: fields may be wrapped in double quotes, a doubled quote inside one stands for a quote, and quoted fields may contain line breaks.',
    'With "Detect automatically", the separator is the one of comma, semicolon, tab and pipe that splits the first 50 rows into the most consistent number of fields.',
    'Each row is written with the new separator. A field is quoted only when it contains the separator, a quote or a line break, unless you ask for every field to be quoted.',
    'Blank lines and a leading byte order mark are dropped. A quote that is out of place is kept as a character and reported; a quote that is never closed stops the conversion and names its line.',
  ],
  faq: [
    {
      q: 'Will this change my decimal commas?',
      a: 'No. Cell values are copied exactly as they are. A value such as 8,49 is wrapped in quotes when the new separator is a comma, so that it stays one field, but it is not turned into 8.49.',
    },
    {
      q: 'Why is the separator detected wrongly?',
      a: 'Detection looks for the separator that gives the same number of fields on most of the first 50 rows. Data with a single column, or with very uneven rows, can fool it. Choose the separator under "From" instead.',
    },
    {
      q: 'How large a file can it convert?',
      a: 'Up to 10 MB of text, which is roughly 100,000 rows of typical data. Everything happens in your browser; the data is not uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Change delimiter',
    intent: 'convert',
    relevance: 35,
    boostWhen: ['semicolonDelimited'],
    text: ['csv'],
  },
  produces: { kinds: ['text/csv', 'text/tab-separated-values'] },
  limits: { maxTextBytes: 10 * 1024 * 1024 },
});
