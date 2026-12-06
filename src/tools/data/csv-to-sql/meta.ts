import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-to-sql',
  category: 'data',
  title: 'CSV to SQL Converter',
  description:
    'Turn a CSV file into CREATE TABLE and INSERT statements for PostgreSQL, MySQL, SQLite or SQL Server.',
  intro:
    'Load a spreadsheet export into a database without writing an import script. Paste or open a CSV and this tool writes a CREATE TABLE statement with a type for every column, followed by INSERT statements in batches of the size you choose.\n\nTypes are inferred conservatively: a column becomes a number only if every value is one, values with leading zeros stay text, and decimals keep every digit instead of passing through a float. Everything happens in your browser.',
  keywords: [
    'insert statements',
    'create table',
    'import csv into database',
    'postgresql',
    'mysql',
    'sqlite',
    'sql server',
    'bulk insert',
    'seed data',
  ],
  related: [
    'data/sql-insert-generator',
    'data/csv-json-converter',
    'data/csv-sort-filter',
    'code/sql-formatter',
    'data/sql-in-clause-generator',
  ],
  howItWorks: [
    'The CSV is read according to RFC 4180, so quoted fields with commas, quotes and line breaks come through intact. Blank and repeated column names are numbered so no column is lost.',
    'Each column gets the narrowest type every value fits: integer, big integer, exact decimal, boolean, date, timestamp, or text. One value that does not fit makes the whole column text.',
    'Names are quoted the way your database expects (double quotes, backticks or square brackets) and text values have their quotes doubled, so a value can never end the statement early.',
    'Rows are grouped into multi-row INSERT statements. SQL Server accepts at most 1000 rows in one, so larger batches are cut to that.',
  ],
  faq: [
    {
      q: 'Why did my number column come out as text?',
      a: 'At least one value in it is not a plain number: a blank written as a space, a unit, a thousands separator, or a leading zero such as 007. Leading zeros are kept on purpose, because ids and postcodes lose meaning without them.',
    },
    {
      q: 'Are the statements safe to run?',
      a: 'Values are written as quoted literals with their quotes doubled (and backslashes doubled for MySQL), so text like a stray quote or a semicolon stays text. Always check the table name and types before running anything against a real database.',
    },
    {
      q: 'How large a CSV can it handle?',
      a: 'Up to 5 MB of text, which is typically tens of thousands of rows. The SQL it writes is usually two to three times the size of the CSV.',
    },
    {
      q: 'How are empty cells written?',
      a: 'As NULL by default. Turn off "Empty cells become NULL" to write them as empty text instead. A column holding empty text is then typed as text, since an empty string is not a valid number or date.',
    },
  ],
  accepts: {
    kinds: ['text/csv'],
    maxFiles: 1,
    action: 'Convert to SQL',
    intent: 'convert',
    relevance: 45,
    text: ['csv'],
  },
  produces: { kinds: ['application/sql'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
