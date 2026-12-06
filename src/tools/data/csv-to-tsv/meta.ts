import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-to-tsv',
  category: 'data',
  title: 'CSV to TSV Converter',
  description:
    'Turn comma-separated values into tab-separated text that pastes straight into spreadsheet columns, with quoted commas read correctly.',
  intro:
    'Tab-separated text is what spreadsheets put on the clipboard, and it is what many databases, bioinformatics tools and command-line programs prefer to read, because commas inside values cause no trouble. Paste or open a CSV file here to get the same table with tabs between the fields.\n\nQuoted fields are read properly, so "Paris, France" stays one value. Quotes are kept only where a field still needs them, such as a value with a line break inside.',
  keywords: [
    'tsv',
    'tab delimited',
    'tab separated values',
    'paste into spreadsheet',
    'comma to tab',
    'csv tab',
  ],
  faq: [
    {
      q: 'Why do some fields still have quotes in the TSV?',
      a: 'A field that contains a tab, a double quote or a line break must stay quoted, otherwise it would be split or run into the next row when the file is read back. Every other field is written bare.',
    },
    {
      q: 'Can I paste the result into a spreadsheet?',
      a: 'Yes. Copy the result and paste it into the first cell of an empty sheet: spreadsheet programs split tab-separated text into columns by themselves.',
    },
    {
      q: 'My file uses semicolons, not commas. Does this still work?',
      a: 'Set "From" to "Detect automatically" or to semicolon. The other options of the delimiter converter are all here too.',
    },
  ],
  accepts: {
    kinds: ['text/csv'],
    maxFiles: 1,
    action: 'Convert to TSV',
    intent: 'convert',
    relevance: 30,
    text: ['csv'],
  },
  produces: { kinds: ['text/tab-separated-values'] },
  preset: { of: 'data/csv-delimiter-converter', values: { from: 'comma', to: 'tab' } },
});
