import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/xlsx-to-csv', {
  sheets: 'Sheets',
  allSheets: 'Every sheet',
  firstSheet: 'First sheet',
  chosenSheet: 'One sheet',
  sheet: 'Sheet name or number',
  sheetPlaceholder: 'Sales, or 2',
  sheetHelp: 'A number counts sheets from the left, hidden ones included.',
  includeHidden: 'Include hidden sheets',
  delimiter: 'Delimiter',
  comma: 'Comma',
  semicolon: 'Semicolon',
  tab: 'Tab',
  pipe: 'Pipe',
  values: 'Values',
  shown: 'As displayed',
  raw: 'Raw',
  valuesHelp:
    'As displayed keeps number formats such as 1,234.50 and 3/14/24. Raw writes full-precision numbers and ISO dates.',
  encoding: 'Encoding',
  utf8: 'UTF-8',
  utf8Bom: 'UTF-8 with BOM (for Excel)',
  utf16: 'UTF-16 LE',
  lineEnding: 'Line endings',
  lf: 'LF (macOS, Linux)',
  crlf: 'CRLF (Windows)',
  action: 'Convert to CSV',
  dropTitle: 'Drop Excel or OpenDocument workbooks here',
  reading: 'Reading the workbook',
  noSheetNamed: (name: string) => `This workbook has no sheet called “${name}”.`,
  noSheetNumbered: (number: number, count: number) =>
    count === 1
      ? `There is no sheet ${number}: this workbook has 1 sheet.`
      : `There is no sheet ${number}: this workbook has ${count} sheets.`,
  sheetList: (names: string) => `Its sheets are: ${names}.`,
  noSheetGiven: 'Type the name or number of the sheet to convert.',
  allHidden: 'Every sheet in this workbook is hidden.',
  allHiddenDetail: 'Turn on “Include hidden sheets” to convert them.',
});
