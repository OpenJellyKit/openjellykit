import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'tsv-to-csv',
  category: 'data',
  title: 'TSV to CSV Converter',
  description:
    'Convert tab-separated text, such as cells copied from a spreadsheet, into properly quoted CSV with every value copied exactly.',
  intro:
    'Copy a range of cells from a spreadsheet and you get tab-separated text. Many importers, APIs and scripts want CSV instead. Paste the tabbed text or open a .tsv file and this tool writes the same table with commas, putting quotes around any value that contains a comma, a quote or a line break so that it still reads as one field.\n\nValues are copied exactly: amounts, dates and ids are not reformatted.',
  keywords: [
    'tab to comma',
    'tab delimited to csv',
    'spreadsheet paste to csv',
    'tsv file',
    'tab separated values',
    'clipboard to csv',
  ],
  faq: [
    {
      q: 'Why are some values wrapped in quotes?',
      a: 'In CSV a comma ends a field, so a value such as "Lyon, France" must be quoted to stay whole. Quotes inside a value are doubled. Values without commas, quotes or line breaks are written as they are.',
    },
    {
      q: 'Can I get semicolons instead of commas?',
      a: 'Yes. Change "To" to semicolon, which is what spreadsheet programs with many European regional settings expect when they open a CSV file.',
    },
    {
      q: 'What happens to empty cells?',
      a: 'They stay empty, so every row keeps the same number of fields as in the original. A row that is a single empty cell is written as "" so it is not mistaken for a blank line.',
    },
  ],
  accepts: {
    kinds: ['text/tab-separated-values'],
    maxFiles: 1,
    action: 'Convert to CSV',
    intent: 'convert',
    relevance: 75,
    bestFor: ['text/tab-separated-values'],
  },
  produces: { kinds: ['text/csv'] },
  preset: { of: 'data/csv-delimiter-converter', values: { from: 'tab', to: 'comma' } },
});
