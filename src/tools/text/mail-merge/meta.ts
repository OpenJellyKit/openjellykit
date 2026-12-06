import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'mail-merge',
  category: 'text',
  title: 'Mail Merge',
  description:
    'Fill a text template with {{placeholders}} from CSV rows to make one personalised letter or message per row.',
  intro:
    'Write a letter, an email or a reminder once, mark the parts that change with {{placeholders}} named after your columns, and paste or open a CSV file. Every row becomes its own copy of the text with the values filled in, shown as you type.\n\nTake the result as one combined text file, with a blank line, a dashed line or a page break between letters, or as a zip with one .txt file per row named from your data. Empty cells can fall back to a default, as in {{store | main}}.',
  keywords: [
    'personalized letters',
    'bulk messages',
    'template filler',
    'csv template',
    'form letter',
    'placeholders',
    'variables',
    'merge fields',
    'batch letters',
    'personalise',
  ],
  related: [
    'text/find-and-replace',
    'data/csv-json-converter',
    'data/csv-formatter',
    'text/word-counter',
    'files/zip-maker',
  ],
  howItWorks: [
    'The first row of the CSV names the columns. A placeholder matches a column by its exact name, then ignoring case, or by position as {{#3}}; {{#}} is the row number.',
    'For each row, every placeholder is replaced with that row’s value. {{name | friend}} uses “friend” when the cell is empty, and a count of the placeholders left blank is shown.',
    'Quoted values with commas or line breaks are read correctly, and the delimiter (comma, semicolon, tab or pipe) is detected unless you choose one.',
    'File names for the zip come from their own pattern, with characters that file systems refuse replaced and duplicates numbered.',
  ],
  faq: [
    {
      q: 'Can it send the emails for me?',
      a: 'No. It only writes the texts. Nothing is sent anywhere, and your template and data stay in this browser tab, so copy or download the letters and send them with your own email program.',
    },
    {
      q: 'What happens if a placeholder names a column that does not exist?',
      a: 'Nothing is merged and the tool tells you which name it could not find, with the list of columns it has, so a typo cannot slip into hundreds of letters.',
    },
    {
      q: 'How many rows can it merge?',
      a: 'Up to 10,000 rows, and up to 32 million characters of letters in total. Each input may hold up to 5 MB of text.',
    },
    {
      q: 'Can it produce Word documents or PDFs?',
      a: 'No, it makes plain text. The page-break option puts a form feed between letters, which many editors and printers treat as a new page.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values', 'text/plain', 'text/markdown'],
    minFiles: 1,
    maxFiles: 2,
    mixedKinds: true,
    action: 'Fill a template',
    intent: 'create',
    relevance: 20,
  },
  produces: { kinds: ['text/plain', 'application/zip'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
