import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'excel-to-pdf',
  category: 'pdf',
  title: 'Excel to PDF Converter',
  description:
    'Print Excel, ODS or CSV sheets as a PDF table with selectable text, header rows on every page and wide tables fitted or split.',
  intro:
    'Drop a spreadsheet and get its sheets as a clean, paginated PDF table, made in your browser. Choose one sheet, the sheets you list, or all of them; each starts on a new page under its name. Header rows repeat on every page, long text wraps, and a table too wide for the page turns the page sideways, shrinks the type to a readable minimum, then continues its columns on extra pages with the first columns repeated.\n\nThe PDF holds the values, not the look: numbers and dates as the file formats them and formulas as their saved results, in a plain table. Cell colours, fonts, borders, charts, pictures and the sheet’s own print settings are not carried over, and the summary before and after the run says what was left out.',
  keywords: [
    'xlsx to pdf',
    'xls to pdf',
    'ods to pdf',
    'spreadsheet to pdf',
    'print spreadsheet',
    'workbook to pdf',
    'sheet to pdf',
    'table to pdf',
    'repeat header rows',
    'fit columns to page',
  ],
  related: [
    'pdf/csv-to-pdf',
    'pdf/docx-to-pdf',
    'pdf/text-to-pdf',
    'pdf/merge-pdf',
    'pdf/images-to-pdf',
    'data/csv-json-converter',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The file is read in a background worker: XLSX, XLS and ODS workbooks with their sheets, CSV and TSV text with its delimiter and encoding detected. Hidden rows, columns and sheets are left out unless you ask for them.',
    'Every cell is measured and columns get their natural width. If they do not fit, the type shrinks to 6 pt at the least; columns that still do not fit continue on extra pages, read left to right, with label columns repeated.',
    'Rows wrap long text, and a row taller than a page continues on the next. The text is embedded in Liberation Sans, so it is selectable and searchable, and covers Latin, Greek and Cyrillic.',
    'Charts, pictures, shapes and comments are counted and reported, not drawn. Characters the font has no glyph for are left out and listed, never dropped silently.',
  ],
  faq: [
    {
      q: 'Will the PDF look like the sheet does in Excel?',
      a: 'No. This prints the cell values as a plain table with the options here. Colours, fonts, borders, conditional formatting, charts, pictures and the print areas set in the file are not kept. For a copy of the sheet as Excel draws it, export to PDF from Excel itself.',
    },
    {
      q: 'What happens to formulas and merged cells?',
      a: 'A formula prints the result saved in the file, formatted as the file formats it. A formula saved without a result prints empty, and the summary counts them. A merged range prints its value once, in its first cell.',
    },
    {
      q: 'How large a spreadsheet can it print?',
      a: 'Files up to 25 MB, and up to 50,000 rows, 200 columns, a million cells and three million characters across the sheets chosen, in a PDF of up to 2,000 pages. Anything larger is refused with a message saying which limit it passed, before any page is made.',
    },
    {
      q: 'Which languages work?',
      a: 'Text in Latin, Greek and Cyrillic scripts. Characters the font lacks, such as Chinese or emoji, are left out and listed after the run. Scripts that need text shaping, such as Arabic, Hebrew and Hindi, are refused, naming the cell, because they would print reading wrongly.',
    },
    {
      q: 'Can it open a password-protected workbook?',
      a: 'No. It says the file is protected. Open it in your spreadsheet program, remove the password, save it and try again.',
    },
    {
      q: 'Is my spreadsheet uploaded?',
      a: 'No. The file is read and the PDF is made in your browser; nothing leaves your device.',
    },
  ],
  accepts: {
    kinds: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/vnd.oasis.opendocument.spreadsheet',
      'text/csv',
      'text/tab-separated-values',
    ],
    maxFiles: 1,
    action: 'Convert to PDF',
    intent: 'convert',
    relevance: 70,
    bestFor: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/vnd.oasis.opendocument.spreadsheet',
    ],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 25 * 1024 * 1024, maxFiles: 1, warnBytes: 10 * 1024 * 1024 },
});
