import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sql-minifier',
  category: 'code',
  title: 'SQL Minifier',
  description:
    'Fold a SQL query onto a single line, dropping comments and extra whitespace without touching strings or quoted names.',
  intro:
    'Some places want a query on one line: a connection string, a YAML or JSON config value, a log search, a code string. Paste a formatted query and get the compact version, with comments removed and every run of spaces and line breaks reduced to one space.\n\nThe scanner knows each dialect’s quoting rules, so text inside strings, quoted names, PostgreSQL dollar-quoted bodies and BigQuery triple-quoted strings comes through unchanged, and a -- inside a string is never mistaken for a comment. Optimizer hints such as /*+ INDEX */ are kept unless you turn that off.',
  keywords: [
    'one line sql',
    'compress query',
    'strip comments',
    'remove whitespace',
    'single line',
    'compact sql',
    'flatten query',
  ],
  faq: [
    {
      q: 'Is the one-line query safe to run?',
      a: 'It should behave exactly like the original. Only whitespace and comments are removed, and spaces are dropped only next to commas, semicolons and inside parentheses, where they never matter. Pick the right dialect so its strings and comments are recognised.',
    },
    {
      q: 'Why do some lines stay separate?',
      a: 'Client commands such as GO in SQL Server, DELIMITER in MySQL and backslash commands in psql only work on a line of their own, so they keep it. Everything between them is joined.',
    },
    {
      q: 'What if a string or comment is never closed?',
      a: 'The tool stops and names the line where it starts, rather than guessing where it ends and possibly cutting your query short.',
    },
  ],
  accepts: {
    kinds: ['application/sql'],
    maxFiles: 1,
    action: 'Minify',
    intent: 'compress',
    relevance: 40,
  },
  produces: { kinds: ['application/sql'] },
  preset: { of: 'code/sql-formatter', values: { mode: 'minify' } },
});
