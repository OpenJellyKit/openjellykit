import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/excel-viewer', {
  values: 'Values',
  shown: 'As displayed',
  raw: 'Raw',
  valuesHelp:
    'As displayed applies number formats such as 1,234.50 and 3/14/24. Raw shows full-precision numbers and ISO dates.',
  dropTitle: 'Drop an Excel or OpenDocument workbook here',
  dropHint: '.xlsx, .xls or .ods. It is read on this device and never uploaded.',
  loadSample: 'Load a sample workbook',
  clear: 'Close the workbook',
  sheets: 'Sheets',
  reading: 'Reading the workbook',
  nothingOpen: 'No workbook open',
  nothingOpenHint: 'Drop a spreadsheet above, or load the sample, to see its sheets here.',
  sheetPanel: 'Sheet contents',
  hiddenTab: (name: string) => `${name} (hidden)`,
  formatXlsx: 'Excel workbook (.xlsx)',
  formatXls: 'Excel 97–2003 workbook (.xls)',
  formatOds: 'OpenDocument spreadsheet (.ods)',
  summary: (name: string, rows: number, columns: number) =>
    `“${name}”: ${pluralize(rows, 'row')} by ${pluralize(columns, 'column')}.`,
  emptySummary: (name: string) => `“${name}” is empty.`,
  rows: 'Rows',
  columns: 'Columns',
  formulas: 'Formulas',
  sheetCount: 'Sheets in file',
  format: 'Format',
  rowHeading: '#',
  cells: 'Cells',
  hiddenNote: 'This sheet is hidden in the workbook. It is shown here so nothing is missed.',
  formulaNote: (count: number) =>
    `${pluralize(count, 'cell holds', 'cells hold')} a formula. Each shows the value the file was last saved with; formulas are not recalculated here.`,
  uncalculatedNote: (count: number) =>
    `${pluralize(count, 'formula was', 'formulas were')} saved without a result and ${count === 1 ? 'shows' : 'show'} as empty.`,
  mergeNote: (count: number) =>
    `${pluralize(count, 'merged range')}: the value of each is shown in its top-left cell.`,
  truncatedNote: (rows: number, totalRows: number, columns: number, totalColumns: number) =>
    rows < totalRows && columns < totalColumns
      ? `Showing the first ${formatNumber(rows)} of ${formatNumber(totalRows)} rows and the first ${formatNumber(columns)} of ${formatNumber(totalColumns)} columns. The Excel to CSV converter exports everything.`
      : rows < totalRows
        ? `Showing the first ${formatNumber(rows)} of ${formatNumber(totalRows)} rows. The Excel to CSV converter exports every row.`
        : `Showing the first ${formatNumber(columns)} of ${formatNumber(totalColumns)} columns. The Excel to CSV converter exports every column.`,
  longCellNote: 'Cells longer than 300 characters are cut short here.',
  emptySheetNote: 'This sheet has no values.',
  sampleBudget: 'Budget',
  sampleNotesSheet: 'Notes',
  sampleMonth: 'Month',
  sampleIncome: 'Income',
  sampleRent: 'Rent',
  sampleGroceries: 'Groceries',
  sampleTransport: 'Transport',
  sampleSaved: 'Saved',
  sampleJanuary: 'January',
  sampleFebruary: 'February',
  sampleMarch: 'March',
  sampleApril: 'April',
  sampleNote: 'Note',
  sampleNote1: 'Rent includes the parking space.',
  sampleNote2: 'Transport in April covers a train ticket to Lyon.',
});
