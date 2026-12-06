import { pluralize } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-table-extractor', {
  output: 'Save as',
  outputCsv: 'CSV',
  outputXlsx: 'Excel (.xlsx)',
  pages: 'Pages',
  pagesPlaceholder: 'All pages',
  pagesHelp: 'Leave empty for every page, or list pages and ranges such as 1-3, 7.',
  wrap: 'Text wrapped inside a cell',
  wrapSpace: 'Join the lines with a space',
  wrapNewline: 'Keep the line breaks',
  formulas: 'Cells that start with =, +, - or @',
  formulasProtect: 'Add an apostrophe so they stay text',
  formulasKeep: 'Leave them exactly as printed',
  formulasHelp:
    'A spreadsheet opening a CSV file runs such cells as formulas. Plain numbers like -5 are never changed.',

  dropTitle: 'Drop a PDF here',
  dropHint: 'One PDF with a text layer. It is read on this device and never uploaded.',
  loadSample: 'Try a sample PDF',
  sampleName: 'sample-order.pdf',
  sampleTitle: 'Spring order summary',
  sampleOrders:
    'Product|Units|Unit price|Total\nGarden hose, 25 m|12|18.50|222.00\nWatering can|30|7.25|217.50\nPruning shears|8|24.90|199.20\nSeed tray, 40 cells|150|1.10|165.00\nCompost, 50 L bag|64|6.80|435.20',
  sampleSecondTitle: 'Deliveries by region',
  sampleDeliveries:
    'Region|Depot|Parcels\nNorth|Leeds|1,204\nMidlands|Coventry|986\nSouth West|Exeter|412\nScotland|Glasgow|538',
  clear: 'Clear',
  find: 'Find tables',
  findAgain: 'Find tables again',
  cancel: 'Cancel',
  loadingEngine: 'Loading the PDF engine',
  readingPage: (done: number, total: number) => `Reading page ${done} of ${total}`,
  emptyTitle: 'No PDF yet',
  emptyText:
    'Add a PDF and press Find tables. You will see every table found, page by page, and can correct its columns and rows before you save.',
  settings: 'Settings',
  resultsTitle: 'Tables',
  tableMark: (index: number) => `T${index}`,
  fileLine: (name: string, pages: number) =>
    `${name}, ${plural(pages, { one: '1 page', other: `${pages} pages` })}`,

  summary: (tables: number, pagesWith: number, pagesRead: number) =>
    tables === 0
      ? `No tables found on ${pluralize(pagesRead, 'page')} read. Add one by hand on any page.`
      : `Found ${pluralize(tables, 'table')} on ${pagesWith} of ${pluralize(pagesRead, 'page')} read.`,
  exportTitle: 'Save the tables',
  downloadCsvOne: 'Download CSV',
  downloadCsvMany: (count: number) => `Download ${count} CSV files (.zip)`,
  downloadXlsx: (count: number) =>
    `Download Excel workbook (${plural(count, { one: '1 sheet', other: `${count} sheets` })})`,
  nothingToSave: 'There is no table to save. Add one by hand on a page that has a table.',
  zipName: (base: string) => `${base}-tables.zip`,
  sheetName: (page: number, index: number) => `Page ${page} table ${index}`,

  page: 'Page',
  pageOption: (page: number, tables: number) =>
    tables === 0 ? `Page ${page}: no table` : `Page ${page}: ${pluralize(tables, 'table')}`,
  previousPage: 'Previous page',
  nextPage: 'Next page',
  pageTitle: (page: number) => `Page ${page}`,
  previewAlt: (page: number, tables: number, guides: number) =>
    `Page ${page}, with ${pluralize(tables, 'table')} outlined and ${pluralize(guides, 'column guide')} drawn as dashed lines.`,
  previewFailed: 'The page picture could not be drawn. The tables below are unaffected.',
  statusNone:
    'No table was found on this page. If there is one, add it by hand and set its columns.',
  statusScanned:
    'This page is a picture with no text in it, probably a scan. Run the PDF through the OCR tool on this site first, then bring the result here.',
  statusBlank: 'This page has no text.',
  turnedNote: (count: number) =>
    `${pluralize(count, 'piece')} of text set at an angle on this page ${count === 1 ? 'is' : 'are'} not read into tables.`,
  droppedNote: (count: number) =>
    `${pluralize(count, 'piece')} of text with no usable position ${count === 1 ? 'was' : 'were'} left out.`,
  truncatedNote:
    'This page draws so many lines that not all of them were examined for ruled tables.',
  addTable: 'Add a table by hand',
  resetPage: 'Undo my changes on this page',

  tableTitle: (index: number, columns: number, rows: number) =>
    `Table ${index}: ${pluralize(columns, 'column')}, ${pluralize(rows, 'row')}`,
  tableCaption: (page: number, index: number) => `Page ${page}, table ${index}`,
  gridStatus: (index: number, columns: number, rows: number, guides: readonly number[]) =>
    guides.length === 0
      ? `Table ${index} has ${pluralize(columns, 'column')} and ${pluralize(rows, 'row')}, with no column guides.`
      : `Table ${index} has ${pluralize(columns, 'column')} and ${pluralize(rows, 'row')}, with column guides at ${guides.join(', ')} points.`,
  ruled: 'Found from drawn lines',
  aligned: 'Found from alignment',
  byHand: 'Set up by hand',
  headerRow: 'First row is headings',
  previewLimit: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total} rows. The file has them all.`,
  column: (index: number) => `Column ${index}`,
  rowNumber: 'Row',
  rowActions: 'Row actions',
  joinRow: (row: number) => `Join row ${row} with the row below`,
  splitRow: (row: number) => `Split row ${row} into one row per line`,
  join: 'Join',
  split: 'Split',
  emptyCell: 'empty',
  removeTable: 'Remove this table',
  downloadTable: 'Download this table as CSV',

  gridTitle: 'Columns and edges',
  gridHelp:
    'Positions are in points from the left or top of the page. Type a value and press Enter, use the arrow keys, or the buttons beside each guide.',
  edgeLeft: 'Left edge',
  edgeRight: 'Right edge',
  edgeTop: 'Top edge',
  edgeBottom: 'Bottom edge',
  guide: (index: number) => `Column guide ${index}`,
  nudgeLeft: (index: number) => `Move column guide ${index} left by 1 point`,
  nudgeRight: (index: number) => `Move column guide ${index} right by 1 point`,
  removeGuide: (index: number) => `Remove column guide ${index}`,
  addGuide: 'Add a column guide',
  guideOutside: (index: number, low: number, high: number) =>
    `Column guide ${index} stays between the guides or edges on either side: type a position from ${low} to ${high} points. Nothing was changed.`,
  edgeOutside: (low: number, high: number) =>
    `Type a position from ${low} to ${high} points. Further in would drop a column guide; remove it first. Nothing was changed.`,
  positionOutside: (low: number, high: number) =>
    `Type a position from ${low} to ${high} points. Nothing was changed.`,
  guideLimit: (columns: number) =>
    `A table can have at most ${columns} columns, so no more guides can be added. Remove one to place it elsewhere.`,
  cutNote: (index: number, found: number, kept: number) =>
    `Table ${index} was found with ${found} columns, more than the ${kept} a table can have here. Columns ${kept} to ${found} are joined in column ${kept}.`,
  noGuides: 'No column guides: everything is in one column. Add a guide to split it.',
  points: 'pt',

  tooManyPages: (count: number, max: number) =>
    `That selection has ${count} pages; this tool reads at most ${max} at a time.`,
  tooManyPagesHelp: 'Choose fewer pages, for example 1-100, and run it again for the rest.',
  scanned: 'This PDF has no text to find tables in.',
  scannedHelp:
    'Its pages are pictures, probably scans. Run it through the OCR tool on this site to add a text layer, then bring the result here.',
  noText: 'The chosen pages have no text.',
  noTextHelp: 'Choose other pages, or check that this is the PDF you meant.',
});
