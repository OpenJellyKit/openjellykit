import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-pivot-table', {
  rows: 'Rows',
  rowsPlaceholder: 'Region, Product',
  rowsHelp: 'One or more columns to group rows by, separated by commas. Blank: the first column.',
  columns: 'Columns',
  columnsPlaceholder: 'Quarter',
  columnsHelp: 'Optional: a column whose values become the columns of the pivot table.',
  values: 'Values',
  valuesPlaceholder: 'Revenue',
  valuesHelp: 'The column to add up. Blank: the last column that holds numbers.',
  aggregate: 'Summarize by',
  sum: 'Sum',
  count: 'Count',
  average: 'Average',
  min: 'Minimum',
  max: 'Maximum',
  totals: 'Show totals',
  output: 'Output',
  csv: 'CSV',
  tsv: 'TSV',
  markdown: 'Markdown',
  textTable: 'Text table',
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect',
  delimiterComma: 'Comma',
  delimiterSemicolon: 'Semicolon',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe',
  header: 'First row is a header',
  inputLabel: 'CSV',
  inputPlaceholder: 'Paste CSV or TSV with a header row, or open a file',
  outputLabel: 'Pivot table',
  total: 'Total',
  blankGroup: '(blank)',
  countOfRows: 'Count of rows',
  aggregateOf: (aggregate: string, column: string) => `${aggregate} of ${column}`,
  noRows: 'The CSV has a header row but no data rows to summarize.',
  noNumbers: (column: string) =>
    `No cell in “${column}” holds a number, so there is nothing to add up. Choose another column, or Count.`,
  noNumericColumn:
    'No column holds numbers, so the rows were counted. Name a column under Values to add one up.',
  sameColumn: (column: string) =>
    `“${column}” cannot be both a grouping and the column that is added up.`,
  tooManyColumns: (limit: string) =>
    `The column grouping has more than ${limit} different values, too many columns for one pivot table. Choose a column with fewer distinct values.`,
  tooManyCells: (limit: string) =>
    `The pivot table would have more than ${limit} cells. Group by fewer or coarser columns.`,
  summary: (groups: number, columns: number, what: string) =>
    `${pluralize(groups, 'group')}${columns > 0 ? ` by ${pluralize(columns, 'column')}` : ''}: ${what}.`,
  skipped: (count: number, column: string) =>
    `${formatNumber(count, 0)} ${count === 1 ? 'cell' : 'cells'} in “${column}” ${count === 1 ? 'is' : 'are'} not a number and ${count === 1 ? 'was' : 'were'} left out.`,
  ragged: (count: number) =>
    `${pluralize(count, 'row')} had a different number of fields from the header and ${count === 1 ? 'was' : 'were'} padded.`,
  sample: `Region,Product,Quarter,Units,Revenue
North,Tea,Q1,120,"1,440.00"
North,Coffee,Q1,80,1200.00
South,Tea,Q1,95,1140.00
South,Coffee,Q1,130,1950.00
North,Tea,Q2,140,1680.00
North,Coffee,Q2,75,1125.00
South,Tea,Q2,88,1056.00
South,Coffee,Q2,150,2250.00
East,Tea,Q2,60,720.00
East,Coffee,Q2,,
`,
});
