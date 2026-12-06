import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/table-format-converter', {
  from: 'Read as',
  to: 'Convert to',
  auto: 'Detect',
  csv: 'CSV',
  tsv: 'TSV',
  markdown: 'Markdown',
  html: 'HTML',
  json: 'JSON',
  latex: 'LaTeX',
  ascii: 'Text table (+--+)',
  box: 'Text table (box lines)',
  header: 'First row is a header',
  headerHelp:
    'Markdown tables, HTML tables with heading cells and JSON objects already say which row is the header.',
  jsonShape: 'JSON rows as',
  objects: 'Objects',
  arrays: 'Arrays',
  pad: 'Line up columns',
  inputLabel: 'Table',
  inputPlaceholder:
    'Paste a table: CSV, TSV, Markdown, HTML, JSON, LaTeX or a text table drawn with | and -',
  outputLabel: 'Converted table',
  columnName: (n: number) => `Column ${n}`,
  textTable: 'a text table',
  converted: (rows: number, columns: number, from: string, to: string) =>
    `${pluralize(rows, 'row')} and ${pluralize(columns, 'column')} read from ${from} and written as ${to}.`,
  withHeader: 'The first row was used as the header.',
  moreTables: (count: number) =>
    `The HTML holds ${count} tables; only the first was converted. HTML Table to CSV Extractor takes them all.`,
  quoteIssues: (count: number) =>
    `${pluralize(count, 'quoting fault')} in the input ${count === 1 ? 'was' : 'were'} kept as written. Check the cells near stray or unclosed quotes.`,
  flattened:
    'Line breaks inside cells became spaces, because a row of this format is a single line.',
  sample: `Planet,Diameter (km),Moons,Ring system
Mercury,"4,879",0,No
Venus,"12,104",0,No
Earth,"12,742",1,No
Mars,"6,779",2,No
Jupiter,"139,820",95,Yes
Saturn,"116,460",146,Yes
`,
});
