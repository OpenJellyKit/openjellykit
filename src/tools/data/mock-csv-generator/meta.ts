import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'mock-csv-generator',
  category: 'data',
  title: 'Mock CSV Generator',
  description:
    'Create a CSV file of realistic fake rows for testing imports, spreadsheets and data pipelines, with a header row and safe quoting.',
  intro:
    'Testing an import screen, a spreadsheet template or an ETL job needs a file with believable rows: names with accents, prices with decimals, dates in a fixed format and some empty cells. Pick a template or list your columns one per line, choose how many rows, and download a comma-separated file with a header row.\n\nValues containing commas or quotes are quoted correctly, and any text that a spreadsheet would run as a formula gets a leading apostrophe, so the file opens safely in Excel, Numbers or LibreOffice.',
  keywords: [
    'fake csv',
    'dummy csv',
    'test csv file',
    'sample spreadsheet data',
    'csv test data',
    'random rows',
    'import testing',
    'excel sample data',
  ],
  faq: [
    {
      q: 'What do empty values look like in the CSV?',
      a: 'A column marked with ? in the schema is left empty in about one row in five: two commas with nothing between them. That is how most spreadsheets and importers read a missing value.',
    },
    {
      q: 'Can I use semicolons instead of commas?',
      a: 'The file uses commas, the most widely accepted separator. Spreadsheets set to a European locale may expect semicolons; their import dialog lets you pick the comma, or convert the file afterwards.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Use as a CSV schema',
    intent: 'create',
    relevance: 5,
  },
  produces: { kinds: ['text/csv'] },
  preset: { of: 'data/mock-data-generator', values: { format: 'csv', rows: 100 } },
});
