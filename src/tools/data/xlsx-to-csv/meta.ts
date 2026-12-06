import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'xlsx-to-csv',
  category: 'data',
  title: 'Excel to CSV Converter',
  description:
    'Export every sheet of an Excel or OpenDocument workbook as its own CSV file, or just the one sheet you need.',
  intro:
    'Turn an .xlsx, .xls or .ods workbook into plain CSV for a database import, a script or a system that will not take spreadsheets. Each sheet becomes its own file, or pick one sheet by name or position. Several workbooks can be converted in one go, and the results download as a single zip.\n\nChoose the delimiter, the line endings and the encoding, including UTF-8 with a byte order mark so Excel reads accents correctly when the CSV is opened again. Values can be written as the spreadsheet displays them or as raw numbers and ISO dates.',
  keywords: [
    'xls to csv',
    'ods to csv',
    'spreadsheet to csv',
    'export sheets',
    'workbook to csv',
    'excel export',
    'semicolon csv',
    'utf-8 bom',
    'tab delimited',
    'save as csv',
  ],
  related: [
    'data/csv-to-xlsx',
    'data/excel-viewer',
    'data/csv-json-converter',
    'data/csv-delimiter-converter',
    'data/csv-cleaner',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The workbook is read in a background worker on your device, so a large file does not freeze the page and Cancel stops it at once.',
    'Each sheet is laid out from cell A1 to its last filled row and column. Empty cells inside that range become empty fields.',
    'Formulas are not recalculated: a formula cell is written as the value the file was last saved with.',
    'Fields that hold the delimiter, a quote or a line break are quoted, and quotes inside them are doubled, as RFC 4180 describes.',
  ],
  faq: [
    {
      q: 'What happens to formulas?',
      a: 'CSV holds values only, so each formula cell is written as the result your spreadsheet program last calculated and saved. A file saved by a program that does not store results, which is rare, gives empty fields for those cells.',
    },
    {
      q: 'Which encoding should I pick?',
      a: 'UTF-8 suits databases, scripts and most modern software. Pick UTF-8 with BOM if the CSV will be opened in Excel, which otherwise may garble accented letters. UTF-16 LE is for older Windows software that asks for Unicode text.',
    },
    {
      q: 'Are hidden sheets exported?',
      a: 'Not unless you turn on Include hidden sheets. Choosing one sheet by its name or number, or the first sheet, works whether that sheet is hidden or not.',
    },
    {
      q: 'Can it open password-protected workbooks?',
      a: 'No. A workbook protected with a password to open is encrypted, and this tool says so instead of guessing. Remove the password in your spreadsheet program first.',
    },
    {
      q: 'How large a workbook can it take?',
      a: 'Files up to 30 MB each, with up to 5 million cells in any one sheet counted across its used range. Files over 8 MB are taken with a warning, as they can need a lot of memory.',
    },
  ],
  accepts: {
    kinds: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/vnd.oasis.opendocument.spreadsheet',
    ],
    action: 'Convert to CSV',
    intent: 'convert',
    relevance: 85,
    bestFor: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/vnd.oasis.opendocument.spreadsheet',
    ],
  },
  produces: { kinds: ['text/csv'] },
  limits: {
    maxInputBytes: 30 * 1024 * 1024,
    warnBytes: 8 * 1024 * 1024,
    maxFiles: 50,
    maxTotalBytes: 300 * 1024 * 1024,
  },
});
