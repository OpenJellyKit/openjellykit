import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/spreadsheet-workbook', {
  emptyFile: 'This file is empty.',
  notASpreadsheet: 'This is not an Excel or OpenDocument spreadsheet.',
  notASpreadsheetDetail: 'Open an .xlsx, .xls or .ods file.',
  encrypted: 'This workbook is protected with a password, so it cannot be opened here.',
  encryptedDetail: 'Open it in your spreadsheet program, remove the password, and save it again.',
  unreadable:
    'This workbook could not be read. It may be damaged or in a format that is not supported.',
  noSheets: 'This workbook has no sheets.',
  sheetTooLarge: (name: string, cells: number, max: number) =>
    `The sheet “${name}” spans ${formatNumber(cells)} cells, more than the ${formatNumber(max)} this tool can lay out.`,
  sheetTooLargeDetail:
    'Its used range may be far larger than its data. Delete the empty rows and columns at its end and save it again.',
  noSheetsToWrite: 'There is nothing to put in the workbook.',
  tooManyRows: (name: string, rows: number) =>
    `“${name}” has ${formatNumber(rows)} rows. An Excel sheet holds at most 1,048,576.`,
  tooManyColumns: (name: string, columns: number) =>
    `“${name}” has ${formatNumber(columns)} columns. An Excel sheet holds at most 16,384.`,
  cellTooLong: (name: string, cell: string) =>
    `Cell ${cell} of “${name}” holds more than 32,767 characters, the most an Excel cell can hold.`,
  defaultSheetName: (index: number) => `Sheet${index}`,
});
