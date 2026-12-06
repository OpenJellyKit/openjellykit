import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-validator',
  category: 'data',
  title: 'CSV Validator',
  description:
    'Check a CSV file for quoting errors, rows with the wrong number of fields, bad headers and encoding problems, by line.',
  intro:
    'When an import fails with "unexpected number of columns" or a name turns into Ã©, the cause is usually one line in thousands. This tool reads the whole file and lists every problem it finds with its line number: quotes that are never closed or sit in the wrong place, rows with too many or too few fields, header names that are blank, repeated or padded with spaces, and text that is not valid UTF-8 or was decoded with the wrong encoding.\n\nIt only reports; nothing is changed. The CSV Formatter can then fix the layout problems it finds.',
  keywords: [
    'csv lint',
    'csv checker',
    'check csv',
    'csv errors',
    'column count',
    'malformed csv',
    'utf-8 check',
    'csv import error',
    'mojibake',
  ],
  related: [
    'data/csv-formatter',
    'data/csv-cleaner',
    'data/csv-delimiter-converter',
    'data/csv-duplicate-rows',
    'data/csv-json-converter',
  ],
  howItWorks: [
    'The data is read as RFC 4180 CSV, with the separator detected among comma, semicolon, tab and pipe unless you choose one. Line numbers count every line break, including those inside quoted values, so they match what a text editor shows.',
    'Each row is compared with the header row, or without a header with the most common number of fields. Every row that differs is listed by the line it starts on.',
    'A file you open is checked byte by byte for sequences that are not valid UTF-8. A UTF-16 file with a byte order mark is decoded as UTF-16. In any input, replacement characters (�), NUL characters and pairs such as Ã© that betray a wrong decoding are reported.',
    'Up to 500 problems are listed in line order, with a count of the rest. Mixed line endings, blank lines and a byte order mark are noted as well.',
  ],
  faq: [
    {
      q: 'Is a semicolon-separated file an error?',
      a: 'No. Comma, semicolon, tab and pipe are all accepted and the one in use is shown in the results. Choose it under "Delimiter" if detection picks the wrong one.',
    },
    {
      q: 'Why are pasted texts not checked for invalid UTF-8?',
      a: 'Pasted text has already been decoded by your browser, so the original bytes are gone. Open the file instead to have its bytes checked. Pasted text is still checked for replacement characters and signs of a wrong decoding.',
    },
    {
      q: 'Can it detect every encoding problem?',
      a: 'No tool can tell for certain which encoding a file was meant to have. This one finds bytes that cannot be UTF-8 and the common traces of UTF-8 read as Windows-1252 or Latin-1. A file that is valid UTF-8 but was saved from wrongly decoded text may still pass if it contains no such traces.',
    },
    {
      q: 'How large a file can it check?',
      a: 'Files up to 10 MB, and the same amount of pasted text. The file is read in your browser and is not uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Validate',
    intent: 'inspect',
    relevance: 45,
    boostWhen: ['parseWarnings'],
    text: ['csv'],
  },
  limits: { maxInputBytes: 10 * 1024 * 1024, maxTextBytes: 10 * 1024 * 1024 },
});
