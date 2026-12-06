import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/excel-to-pdf', {
  // Options
  sheets: 'Sheets',
  allSheets: 'All sheets',
  firstSheet: 'First sheet',
  chosenSheets: 'Sheets I list',
  sheetList: 'Sheets to print',
  sheetListPlaceholder: '1, 3-4, Summary',
  sheetListHelp: 'Numbers or names from the list of sheets, separated by commas.',
  headerRows: 'Header rows',
  headerRowsHelp: 'Printed in bold and repeated at the top of every page.',
  none: 'None',
  paper: 'Page size',
  orientation: 'Orientation',
  auto: 'Auto',
  portrait: 'Portrait',
  landscape: 'Landscape',
  orientationHelp: 'Auto turns the page sideways when the columns are wider than an upright page.',
  fit: 'Wide tables',
  fitShrink: 'Shrink to fit, then split',
  fitSplit: 'Keep the type size and split',
  fitHelp:
    'Shrinking stops at 6 pt. Columns that still do not fit continue on extra pages, in order from left to right.',
  labelColumns: 'Columns repeated on split pages',
  labelColumnsHelp:
    'The first columns, such as names or dates, printed again at the left of each extra page.',
  fontSize: 'Type size',
  pt: 'pt',
  margin: 'Margins',
  mm: 'mm',
  grid: 'Grid lines',
  zebra: 'Shade alternate rows',
  pageNumbers: 'Page numbers',
  includeHidden: 'Include hidden rows, columns and sheets',
  delimiter: 'Delimiter',
  delimiterHelp: 'For CSV and TSV files only.',
  detect: 'Detect',
  comma: 'Comma',
  semicolon: 'Semicolon',
  tab: 'Tab',
  pipe: 'Pipe',

  // The page
  dropTitle: 'Drop a spreadsheet here',
  dropHint: 'XLSX, XLS, ODS, CSV or TSV, or click to choose',
  dropHintText: 'CSV or TSV, or click to choose',
  fileTitle: 'Your file',
  removeFile: 'Remove the file',
  reading: 'Reading the file…',
  optionsTitle: 'Options',
  resultTitle: 'PDF',
  makePdf: 'Make PDF',
  cancel: 'Cancel',
  download: 'Download PDF',
  layingOut: 'Laying out pages…',
  emptyTitle: 'No PDF yet',
  emptyHint: 'Choose a spreadsheet, check the options, then make the PDF.',
  stale: 'The file or the options changed after this PDF was made. Make it again to use them.',

  // About the file
  kindXlsx: 'Excel workbook',
  kindXls: 'Excel 97–2003 workbook',
  kindOds: 'OpenDocument spreadsheet',
  kindCsv: 'CSV file',
  kindTsv: 'TSV file',
  fileSummaryWorkbook: (kind: string, sheets: number, rows: number) =>
    `${kind}: ${pluralize(sheets, 'sheet')}, ${pluralize(rows, 'row')} in all`,
  fileSummaryText: (kind: string, rows: number) => `${kind}: ${pluralize(rows, 'row')}`,
  sheetsTitle: 'Sheets',
  numberHead: '#',
  sheetHead: 'Sheet',
  rowsHead: 'Rows',
  columnsHead: 'Columns',
  notesHead: 'Notes',
  rowsLabel: 'Rows',
  columnsLabel: 'Columns',
  encodingLabel: 'Read as',
  encodingUtf8: 'UTF-8',
  encodingUtf16: 'UTF-16',
  encodingWindows1252: 'Windows-1252 (Western European), because the file is not valid UTF-8',
  delimiterLabel: 'Delimiter',
  hiddenSheet: 'hidden',
  emptySheet: 'empty',
  hiddenRows: (count: number) => pluralize(count, 'hidden row'),
  hiddenColumns: (count: number) => pluralize(count, 'hidden column'),
  hiddenSheets: (count: number) => pluralize(count, 'hidden sheet'),
  mergedRanges: (count: number) => pluralize(count, 'merged range'),
  overRowLimitShort: (limit: string) => `over ${limit} rows`,
  overRowLimit: (limit: string) =>
    `This file has more than ${limit} rows, more than this tool prints at once.`,
  listSeparator: ', ',
  charts: (count: number) =>
    `${pluralize(count, 'chart')} in this workbook will not be drawn: the PDF holds the cells only.`,
  pictures: (count: number) =>
    `${pluralize(count, 'picture')} in this workbook will not be drawn: the PDF holds the cells only.`,
  shapes: 'Shapes and text boxes in this workbook will not be drawn: the PDF holds the cells only.',
  comments: 'Comments and notes on cells are not printed.',
  formulasWithoutValue: (count: number) =>
    `${pluralize(count, 'formula')} ${count === 1 ? 'was' : 'were'} saved without a result and will print empty. Open the file in your spreadsheet program and save it again to store the results.`,
  notCarried:
    'Formulas print their saved results and numbers and dates print as the file formats them. Cell colours, fonts, borders, conditional formatting and the sheet’s own print settings are not carried over: the PDF is a plain table laid out with the options here.',

  // The result
  resultSummary: (pages: number, size: string, paper: string, orientation: string) =>
    `${pluralize(pages, 'page')}, ${size}, ${paper} ${orientation.toLowerCase()}`,
  tableLabel: 'Table',
  sheetResult: (rows: number, columns: number, pages: number) =>
    `${pluralize(rows, 'row')} × ${pluralize(columns, 'column')} on ${pluralize(pages, 'page')}`,
  typeSize: (size: number) => `${size} pt type`,
  naturalHint: (size: string) => `${size}, columns at their natural width`,
  wrappedHint: (size: string) => `${size}, long text wrapped to fit the page width`,
  shrunkHint: (size: string) => `${size}, shrunk to fit the page width`,
  splitHint: (size: string, parts: number, ranges: string, labels: number) =>
    labels > 0
      ? `${size}, columns split into ${parts} parts (${ranges}), with ${pluralize(labels, 'label column')} repeated`
      : `${size}, columns split into ${parts} parts (${ranges})`,
  columnRange: (first: string, last: string) => `${first}–${last}`,
  missingCharacters: (characters: string, cells: number) =>
    cells > 0
      ? `The PDF’s font has no glyph for these characters, so they were left out of ${pluralize(cells, 'cell')}: ${characters}`
      : `The PDF’s font has no glyph for these characters, so they were left out of the sheet names printed on the pages: ${characters}`,
  headerTooTall: (sheet: string) =>
    `${sheet}: the header rows take more than half a page, so they are printed once, not on every page.`,
  rowsSplit: (sheet: string, count: number) =>
    `${sheet}: ${pluralize(count, 'row')} taller than a page ${count === 1 ? 'continues' : 'continue'} onto the next page.`,
  labelsReduced: (sheet: string, kept: number) =>
    kept > 0
      ? `${sheet}: only ${pluralize(kept, 'label column')} could be repeated; more would have taken over 40% of the page width.`
      : `${sheet}: the label columns are too wide to repeat on every page, so they are printed once.`,
  skippedEmpty: (names: string) => `Empty sheets left out: ${names}.`,
  hiddenLeftOut: (what: string) =>
    `Left out because they are hidden in the file: ${what}. Turn on “Include hidden rows, columns and sheets” to print them.`,
  mergesNote: (count: number) =>
    `${pluralize(count, 'merged range')}: each prints its value once, in its first cell, and the rest of the range stays empty.`,
  formulasWithoutValueIn: (sheet: string, count: number) =>
    `${sheet}: ${pluralize(count, 'formula')} had no saved result and printed empty.`,

  // Page furniture
  pageNumber: (page: number, pages: number) => `Page ${page} of ${pages}`,
  marginSheet: (sheet: string) => sheet,
  marginColumns: (first: string, last: string) => `Columns ${first}–${last}`,
  marginSheetColumns: (sheet: string, first: string, last: string) =>
    `${sheet} · columns ${first}–${last}`,

  // Errors
  emptyFile: (name: string) => `${name} is empty.`,
  notText: (name: string) =>
    `${name} does not look like a CSV or TSV file: it holds binary data, not text.`,
  notAWorkbook: (name: string) =>
    `${name} is not a spreadsheet this tool can read. It takes XLSX, XLS, ODS, CSV and TSV files.`,
  passwordProtected: (name: string) =>
    `${name} is protected with a password. Open it in your spreadsheet program, remove the password, save it and try again.`,
  unreadable: (name: string) =>
    `${name} could not be read. It may be damaged, or saved in a format this tool does not read.`,
  unpacksTooLarge: (name: string, megabytes: number) =>
    `${name} unpacks to more than ${megabytes} MB, too much to read in a browser tab.`,
  declaresTooManyCells: (name: string) =>
    `${name} declares millions of filled cells, far more than this tool prints. It was not read.`,
  allHidden:
    'Every sheet in this workbook is hidden. Turn on “Include hidden rows, columns and sheets” to print them.',
  nothingToPrint: (name: string) => `${name} has no cells with anything in them to print.`,
  firstSheetEmpty: (sheet: string) =>
    `The first sheet, ${sheet}, is empty. Choose “All sheets”, or list the sheets to print.`,
  listSheets: 'List the sheets to print, by number or by name.',
  unknownSheet: (item: string) => `This workbook has no sheet called “${item}”.`,
  sheetsAre: (list: string) => `Its sheets are: ${list}.`,
  numberedSheet: (position: number, name: string) => `${position} ${name}`,
  sheetTooManyRows: (sheet: string, limit: string) =>
    `${sheet} has more than ${limit} rows; this tool prints up to ${limit} rows at once.`,
  tooManyRows: (rows: string, limit: string) =>
    `The sheets chosen have ${rows} rows; this tool prints up to ${limit} rows at once.`,
  tooManyRowsDetail:
    'Print fewer sheets at a time, or copy part of the sheet into a new file and print that.',
  tooManyColumns: (sheet: string, columns: string, limit: string) =>
    `${sheet} has ${columns} columns; this tool prints up to ${limit}.`,
  tooManyColumnsDetail:
    'Hide or delete the columns you do not need in your spreadsheet program, then try again.',
  tooManyCells: (cells: string, limit: string) =>
    `The sheets chosen have ${cells} cells; this tool prints up to ${limit} at once.`,
  tooManyCharacters: (limit: string) =>
    `The sheets chosen hold more than ${limit} characters, more than this tool prints at once.`,
  tooManyPages: (pages: string, limit: string) =>
    `This would make ${pages} pages; this tool makes PDFs of up to ${limit} pages.`,
  tooManyPagesDetail:
    'Choose a smaller type size or margins, fewer repeated columns, or print fewer sheets at a time.',
  cellOfSheet: (sheet: string, column: string, row: number) => `Cell ${column}${row} of ${sheet}`,
  cellOfFile: (column: string, row: number) => `Row ${row}, column ${column},`,
  complexScript: (where: string, scripts: string) =>
    `${where} has ${scripts} text, which this tool cannot lay out correctly.`,
  complexScriptDetail:
    'Right-to-left scripts and scripts whose letters join or reorder need text shaping that this tool does not do, so it stops rather than print text that reads wrongly. To print the rest, delete or replace that text in a copy of the file; to print it as it is, use your spreadsheet program’s own export to PDF.',
});
