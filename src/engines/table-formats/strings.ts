import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/table-formats', {
  empty: 'There is no table here yet.',
  noMarkdownTable:
    'No Markdown table was found. A Markdown table needs a header row followed by a line such as | --- | --- |.',
  noHtmlTable: 'No <table> element was found in this HTML.',
  emptyHtmlTable: 'The HTML tables found here have no rows.',
  noDomParser: 'This browser cannot read HTML here, so the tables cannot be extracted.',
  tooManyCells: (limit: string) =>
    `Once merged cells are expanded, this table has more than ${limit} cells, which is too many to convert safely.`,
  notJson: 'This is not valid JSON.',
  notJsonAt: (line: number, column: number) =>
    `This is not valid JSON: the problem is on line ${line}, column ${column}.`,
  jsonNotArray: 'The JSON must be an array of rows: objects, or arrays of values.',
  jsonMixedRows:
    'Every item of the JSON array must be the same kind of row: all objects, or all arrays.',
  jsonBadRow: (index: number) =>
    `Item ${index} of the JSON array is a single value, not a row. Each item must be an object or an array.`,
  jsonTooDeep: (limit: number) =>
    `The JSON is nested more than ${limit} levels deep, which is too deep to convert.`,
  noLatexTable: 'No tabular environment was found. The table must start with \\begin{tabular}.',
  unclosedLatexTable: (name: string) =>
    `The ${name} environment is never closed with \\end{${name}}.`,
  noAsciiTable: 'No text table was found. Rows must separate their cells with | or │.',
});
