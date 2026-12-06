import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'excel-viewer',
  category: 'data',
  title: 'Excel and ODS Spreadsheet Viewer',
  description:
    'Open an .xlsx, .xls or .ods spreadsheet without Excel and browse each sheet in its own tab, with formulas shown as values.',
  intro:
    'Look inside a spreadsheet someone sent you when you do not have Excel, LibreOffice or Numbers to hand, or would rather not open an unknown file in them. Each sheet gets its own tab, hidden sheets included and marked, with row numbers and column letters as in a spreadsheet program.\n\nCells show the values the file was saved with, formatted as the author set them, or raw when you want the exact numbers and ISO dates. Formulas, macros and links in the file are never run. A large sheet shows its first 500 rows and 52 columns, and the counts tell you how much more there is.',
  keywords: [
    'xlsx viewer',
    'xls viewer',
    'ods viewer',
    'open xlsx',
    'view spreadsheet',
    'read excel file',
    'without excel',
    'workbook sheets',
    'libreoffice calc',
    'preview spreadsheet',
  ],
  related: [
    'data/xlsx-to-csv',
    'data/csv-to-xlsx',
    'data/csv-analyzer',
    'data/csv-json-converter',
    'data/sqlite-browser',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The file is read in a background worker on your device. Nothing is uploaded, and the file is not kept once you close it or leave the page.',
    'Each sheet is laid out from cell A1 to its last filled row and column, measured from the cells themselves rather than from the size the file claims.',
    'A formula cell shows the result your spreadsheet program last saved with the file. Formulas are counted per sheet but never recalculated or run.',
    'Merged cells show their value in the top-left cell of the merge. Styles, charts, images and comments are not shown.',
  ],
  faq: [
    {
      q: 'Why does a formula show a value instead of the formula?',
      a: 'The viewer shows what a reader of the spreadsheet sees: the result the file was saved with. The number of formula cells on each sheet is shown, so you know which values were calculated.',
    },
    {
      q: 'Is it safe to open a file I do not trust here?',
      a: 'The file is only read as data. Macros, external links and formulas are never run, and nothing in it can make the page contact another site.',
    },
    {
      q: 'Can it open password-protected workbooks?',
      a: 'No. A workbook protected with a password to open is encrypted, and the viewer says so rather than showing nothing.',
    },
    {
      q: 'How big a file can it open?',
      a: 'Files up to 30 MB, with up to 5 million cells in a sheet’s used range. The first 500 rows and 52 columns of a sheet are drawn; the Excel to CSV converter exports all of it.',
    },
  ],
  accepts: {
    kinds: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/vnd.oasis.opendocument.spreadsheet',
    ],
    maxFiles: 1,
    action: 'View spreadsheet',
    intent: 'inspect',
    relevance: 80,
    bestFor: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/vnd.oasis.opendocument.spreadsheet',
    ],
  },
  limits: { maxInputBytes: 30 * 1024 * 1024, warnBytes: 8 * 1024 * 1024 },
});
