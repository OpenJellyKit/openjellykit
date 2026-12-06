import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-to-sql',
  category: 'data',
  title: 'JSON to SQL Converter',
  description:
    'Turn an array of JSON objects into SQL INSERT statements, with an optional CREATE TABLE, for five common databases.',
  intro:
    'Seeding a test database, moving an API export into a table or sharing a fixture with someone who lives in SQL means writing INSERT statements by hand. Paste an array of JSON objects and each object becomes a row: every key that appears in any object becomes a column, and a missing key becomes NULL.\n\nPick PostgreSQL, MySQL or MariaDB, SQLite, SQL Server or standard SQL, and names and strings are quoted the way that database expects, so apostrophes, reserved words and odd characters cannot break the script. Column types for CREATE TABLE are inferred from the values; check them before you run it against real data.',
  keywords: [
    'insert statements',
    'create table',
    'seed database',
    'json to mysql',
    'json to postgres',
    'json to sqlite',
    'sql server insert',
    'import json',
    'generate sql',
  ],
  related: [
    'data/csv-to-sql',
    'data/sql-insert-generator',
    'data/json-to-csv',
    'data/json-flatten',
    'code/json-formatter',
  ],
  howItWorks: [
    'The JSON is read by a strict parser that keeps numbers exactly as written, so a 20-digit id is inserted with all its digits.',
    'Columns are collected from every object in order of first appearance. Whole numbers become INTEGER or BIGINT (or an exact NUMERIC when larger), other numbers floating point, true and false BOOLEAN or BIT, and nested objects and arrays JSON text. A column with mixed kinds of value becomes text.',
    'Identifiers are always quoted, and string values are written as literals with quotes doubled (and, for MySQL, backslashes escaped), so a value such as O’Neil or a stray semicolon stays data.',
  ],
  faq: [
    {
      q: 'Is the output safe to run against my database?',
      a: 'The quoting means values cannot escape their literals, but always read the script first: the inferred column types are a best guess from the sample you pasted, and CREATE TABLE fails if the table already exists.',
    },
    {
      q: 'How are nested objects and arrays stored?',
      a: 'As compact JSON text in a single column. PostgreSQL gets a JSONB column and MySQL a JSON column; SQLite and SQL Server store it as text. To spread nested values over columns instead, flatten the JSON first.',
    },
    {
      q: 'Why does a money column come out as floating point?',
      a: 'A number with a fraction such as 12.50 is typed as floating point because that suits most data. For amounts that must stay exact, change the type to DECIMAL with the precision you need before running the script. The values themselves are written exactly as in your JSON.',
    },
    {
      q: 'How many rows can it convert?',
      a: 'Up to 5 MB of JSON, typically tens of thousands of rows. Choose 100 or 1,000 rows per INSERT for much faster loading; SQL Server accepts at most 1,000 rows in one statement.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Convert to SQL',
    intent: 'convert',
    relevance: 25,
    boostWhen: ['arrayOfObjects'],
    text: ['json'],
  },
  produces: { kinds: ['application/sql'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
