import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/html-table-to-csv', {
  format: 'Output',
  csv: 'CSV',
  tsv: 'TSV',
  json: 'JSON',
  which: 'Tables',
  all: 'All tables',
  one: 'One table',
  tableNumber: 'Table number',
  spans: 'Merged cells',
  repeat: 'Repeat the text',
  blank: 'Leave blank',
  spansHelp: 'What fills the extra rows and columns a rowspan or colspan covers.',
  header: 'First row is a header',
  headerHelp:
    'Used for JSON objects. Rows of <th> cells or inside <thead> always count as headers.',
  jsonShape: 'JSON rows as',
  objects: 'Objects',
  arrays: 'Arrays',
  nested: 'Include nested tables',
  inputLabel: 'HTML',
  inputPlaceholder: 'Paste HTML that contains one or more <table> elements, or open an .html file',
  outputLabel: 'Extracted tables',
  noSuchTable: (n: number, count: number) =>
    `There is no table ${n}: the HTML holds ${pluralize(count, 'table')}.`,
  onlyNested:
    'Every table in this HTML sits inside another table. Turn on nested tables to include them.',
  extracted: (tables: number, rows: number) =>
    `${pluralize(tables, 'table')} extracted, ${pluralize(rows, 'row')} in all.`,
  extractedOne: (n: number, count: number, rows: number, columns: number) =>
    `Table ${n} of ${count} extracted: ${pluralize(rows, 'row')} and ${pluralize(columns, 'column')}.`,
  merged: (count: number) =>
    `${pluralize(count, 'merged cell')} ${count === 1 ? 'was' : 'were'} expanded so every row has the same width.`,
  separated: 'In CSV and TSV the tables follow one another, separated by an empty line.',
  sample: `<h2>Opening hours</h2>
<table>
  <caption>Branch libraries</caption>
  <thead>
    <tr><th>Branch</th><th>Weekdays</th><th>Saturday</th><th>Sunday</th></tr>
  </thead>
  <tbody>
    <tr><td>Central</td><td>9:00–20:00</td><td>10:00–17:00</td><td>12:00–16:00</td></tr>
    <tr><td>Riverside</td><td>9:00–18:00</td><td colspan="2">10:00–14:00</td></tr>
    <tr><td rowspan="2">Hillcrest &amp; Annex</td><td>10:00–18:00</td><td>Closed</td><td>Closed</td></tr>
    <tr><td>Late opening Thursday<br>until 21:00</td><td>Closed</td><td>Closed</td></tr>
  </tbody>
</table>
<h2>Fines</h2>
<table>
  <tr><th>Item</th><th>Per day</th></tr>
  <tr><td>Book</td><td>€0.20</td></tr>
  <tr><td>DVD</td><td>€0.50</td></tr>
</table>
`,
});
