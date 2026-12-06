import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-to-csv',
  category: 'data',
  title: 'JSON to CSV Converter',
  description:
    'Flatten a JSON array into CSV rows that open cleanly in Excel, Numbers or Google Sheets, with a column for every key in any record.',
  intro:
    'An API answered with a JSON array and you need it in a spreadsheet. Paste the array, or open the .json file, and each object becomes a row. The column list is built from every key that appears anywhere in the array, so records with missing or extra properties still line up under the right headings.\n\nNested objects and lists are kept as JSON text inside their cell rather than thrown away, and any value containing a comma, a quote or a line break is quoted the way spreadsheet programs expect.',
  keywords: [
    'json to csv',
    'json to excel',
    'json to spreadsheet',
    'flatten json',
    'export json',
    'api response to csv',
    'json array to table',
    'json to tsv',
  ],
  related: ['data/csv-json-converter', 'code/json-formatter', 'data/csv-sort-filter'],
  faq: [
    {
      q: 'My objects do not all have the same keys. What happens?',
      a: 'Every key seen in any object becomes a column, in the order it first appears. Where an object lacks a key, its cell is left empty, so no data is dropped and no row shifts sideways.',
    },
    {
      q: 'How are nested objects and arrays written?',
      a: 'As JSON text inside a single cell. A spreadsheet shows it as one value, and converting the CSV back gives you the same text to parse again.',
    },
    {
      q: 'How do I get tabs or semicolons instead of commas?',
      a: 'Choose the delimiter above the input. Semicolons suit spreadsheet programs set to a locale that uses the comma as a decimal mark; tabs paste straight into a sheet.',
    },
    {
      q: 'Can it read CSV and give me JSON?',
      a: 'Yes. Change Convert to "CSV to JSON", or press the swap button to feed the result back in. This page opens with JSON to CSV selected.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Convert to CSV',
    intent: 'convert',
    relevance: 70,
    boostWhen: ['arrayOfObjects'],
    text: ['json'],
  },
  produces: { kinds: ['text/csv'] },
  preset: { of: 'data/csv-json-converter', values: { direction: 'json-to-csv' } },
});
