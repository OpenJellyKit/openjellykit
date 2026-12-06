import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/sql-formatter', {
  mode: 'Mode',
  format: 'Format',
  minify: 'Minify',
  dialect: 'Dialect',
  standardSql: 'Standard SQL',
  postgresql: 'PostgreSQL',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  sqlite: 'SQLite',
  transactsql: 'SQL Server (T-SQL)',
  bigquery: 'BigQuery',
  plsql: 'Oracle PL/SQL',
  snowflake: 'Snowflake',
  redshift: 'Amazon Redshift',
  spark: 'Spark SQL',
  duckdb: 'DuckDB',
  trino: 'Trino and Presto',
  db2: 'IBM Db2',
  hive: 'Hive',
  keywordCase: 'Keywords',
  asWritten: 'As written',
  upper: 'UPPER',
  lower: 'lower',
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  tabs: 'Tabs',
  keepHints: 'Keep optimizer hints',
  keepHintsHelp: 'Comments that start with /*+ or /*! are instructions to some databases.',
  inputLabel: 'SQL',
  inputPlaceholder: 'Paste SQL here, or drop a .sql file',
  outputLabel: 'Result',
  cannotFormat: 'This SQL could not be formatted.',
  atLineColumn: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}`,
  unexpected: (text: string) => `unexpected “${text}”.`,
  endsEarly: 'the query ends before it is complete.',
  tryDialect: 'If the query is valid, choose the dialect your database uses.',
  unterminatedString: (line: number) =>
    `The quoted text that starts on line ${line} is never closed.`,
  unterminatedComment: (line: number) => `The comment that starts on line ${line} is never closed.`,
  unterminatedHint: 'Nothing was minified, so that no part of the query is lost.',
  saved: (before: string, after: string, percent: string) =>
    `${before} down to ${after}: ${percent}% smaller.`,
  notSmaller: (size: string) => `${size}. This SQL is already as compact as it can be.`,
  sample: `-- Monthly revenue per customer, last quarter
select c.id, c.name, date_trunc('month', o.placed_at) as month,
  count(*) as orders, sum(o.total) as revenue
from customers c join orders o on o.customer_id = c.id
where o.placed_at >= now() - interval '3 months' and o.status <> 'cancelled' /* refunds are separate */
group by c.id, c.name, month having sum(o.total) > 100
order by revenue desc limit 20;`,
});
