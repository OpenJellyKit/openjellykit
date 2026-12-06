import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-to-xlsx',
  category: 'data',
  title: 'CSV to Excel Converter',
  description:
    'Turn CSV and TSV files into an Excel .xlsx workbook, with several files combined as separate sheets of one workbook.',
  intro:
    'Make a proper Excel workbook from a CSV export, so it opens with its columns intact instead of going through an import wizard. Drop one file to get one workbook, or drop several to get a single workbook with a sheet for each, named after the files. The delimiter is detected, or you can set it.\n\nNumbers become real numbers you can sum and sort, while codes such as ZIP codes with leading zeros, long account numbers and phone numbers with a plus sign stay text, so no digit is lost. Text that starts with an equals sign is stored as text and never runs as a formula.',
  keywords: [
    'csv to excel',
    'tsv to xlsx',
    'combine csv',
    'merge csv files',
    'csv to spreadsheet',
    'make xlsx',
    'excel workbook',
    'multiple sheets',
    'leading zeros',
    'semicolon csv',
  ],
  related: [
    'data/xlsx-to-csv',
    'data/excel-viewer',
    'data/csv-cleaner',
    'data/csv-delimiter-converter',
    'data/csv-json-converter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each file is read as UTF-8, or as UTF-16 when it starts with a UTF-16 byte order mark. A file that is not valid UTF-8 is read as Windows-1252, the encoding Excel on Windows writes.',
    'Rows are split by RFC 4180 rules, so quoted fields may hold the delimiter, quotes and line breaks. With Detect, the delimiter that splits the first rows most evenly is used.',
    'A value becomes a number only when it is written as a plain number of at most 15 significant digits. Empty fields become empty cells.',
    'The workbook is written in a background worker on your device. Sheet names are cut to 31 characters and made unique, as Excel requires.',
  ],
  faq: [
    {
      q: 'Why did some numbers stay as text?',
      a: 'Values with leading zeros, a plus sign, thousands separators, currency symbols or more than 15 significant digits are kept as text, because turning them into numbers would change them. Choose Everything as text to keep every value exactly as written.',
    },
    {
      q: 'What are the sheets called?',
      a: 'Each sheet takes the name of its file without the extension, with the characters Excel forbids in sheet names replaced and repeats numbered, such as sales (2).',
    },
    {
      q: 'Are dates converted?',
      a: 'No. Dates are written in so many ways that guessing would turn some into the wrong day, so they are kept as text exactly as they appear in the CSV.',
    },
    {
      q: 'How much can it convert?',
      a: 'Up to 50 files of 40 MB each, and 200 MB in all. A sheet can hold at most 1,048,576 rows and 16,384 columns, which is Excel’s own limit, and a longer file is refused with a message.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    minFiles: 1,
    action: 'Convert to Excel',
    intent: 'convert',
    relevance: 70,
    prefersMany: true,
  },
  produces: { kinds: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] },
  limits: {
    maxInputBytes: 40 * 1024 * 1024,
    warnBytes: 10 * 1024 * 1024,
    maxFiles: 50,
    maxTotalBytes: 200 * 1024 * 1024,
  },
});
