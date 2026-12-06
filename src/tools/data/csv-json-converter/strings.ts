import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const DELIMITER_WORDS = {
  comma: 'comma',
  semicolon: 'semicolon',
  tab: 'tab',
  pipe: 'pipe',
  custom: 'custom',
} as const;

export const s = defineStrings('data/csv-json-converter', {
  direction: 'Convert',
  csvToJson: 'CSV to JSON',
  jsonToCsv: 'JSON to CSV',
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',
  header: 'First row is a header',
  detectTypes: 'Detect numbers and booleans',
  escapeFormulas: 'Escape spreadsheet formulas',
  escapeFormulasHelp: 'Text starting with =, +, - or @ gets a leading apostrophe.',
  inputLabel: 'Input',
  inputPlaceholder: 'Paste CSV or JSON here, or drop a file',
  resultLabel: 'Result',
  rowsConverted: (rows: number, delimiter: keyof typeof DELIMITER_WORDS) =>
    `${pluralize(rows, 'row')} converted, ${DELIMITER_WORDS[delimiter]}-separated.`,
  tableConverted: (rows: number, columns: number, delimiter: keyof typeof DELIMITER_WORDS) =>
    `${pluralize(rows, 'row')} and ${pluralize(columns, 'column')} converted, ${DELIMITER_WORDS[delimiter]}-separated.`,
  raggedRows: (rows: number) =>
    `${pluralize(rows, 'row')} had a different number of fields than the header; missing values were left empty and extras dropped.`,
  rowsWritten: (rows: number) => `${pluralize(rows, 'row')} written.`,
  tableWritten: (rows: number, columns: number) =>
    `${pluralize(rows, 'row')} and ${pluralize(columns, 'column')} written.`,
  formulasEscaped: (cells: number) =>
    `${pluralize(cells, 'cell')} started like a spreadsheet formula and ${cells === 1 ? 'was' : 'were'} prefixed with an apostrophe to stay as text.`,
});
