import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-join',
  category: 'data',
  title: 'CSV Join',
  description:
    'Join two CSV tables on matching key columns, with inner, left, right or full outer joins, the way a lookup formula would.',
  intro:
    'Put a table on each side, such as orders on the left and customers on the right, and this tool adds the matching right-hand columns to every left row. It does what a spreadsheet lookup does, without formulas to drag down and without losing rows that have several matches.\n\nChoose the join type: Inner keeps only rows that match, Left keeps every left row, Right every right row, and Full outer every row of both. Keys can span several columns and can be named differently on each side. By default case and stray spaces around keys are ignored.',
  keywords: [
    'vlookup',
    'xlookup',
    'merge tables',
    'combine csv files',
    'lookup table',
    'inner join',
    'left join',
    'outer join',
    'match rows',
    'sql join',
  ],
  related: [
    'data/csv-diff',
    'data/sql-on-csv',
    'data/csv-merge-columns',
    'data/csv-sort-filter',
    'data/csv-duplicate-rows',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Both tables are read as RFC 4180 CSV, so quoted fields with commas and line breaks are understood. The delimiter is detected separately for each table unless you choose one.',
    'With no key named, the first column name both tables share is used. Name the keys yourself to join on columns with different names, such as id on the left and customer_id on the right, or on several columns at once.',
    'Each left row is paired with every right row that has the same key, so a key that appears twice on the right gives two result rows. Rows whose key is empty never match.',
    'The result has every left column followed by the right columns other than its key. A right column whose name is already used gets a number, such as note_2. It keeps the left table’s delimiter.',
  ],
  faq: [
    {
      q: 'How is this different from a spreadsheet lookup?',
      a: 'A lookup formula returns only the first match. Here every match becomes a row, and you are told how many keys appeared more than once on the right, so duplicates cannot hide.',
    },
    {
      q: 'Which table goes on the left?',
      a: 'The one whose rows you want to keep: usually the longer table of records, such as orders. The lookup table, such as customers or prices, goes on the right.',
    },
    {
      q: 'Why did a row not match although the keys look the same?',
      a: 'Check for differences the eye misses, such as 007 and 7 or a non-breaking space. Case and ordinary spaces around keys are ignored unless you turn that off.',
    },
    {
      q: 'How large can the tables be?',
      a: 'Up to 5 MB each. A join that would produce more than 10 million cells, or more than 32 MB of text, is stopped with a message, as that usually means a key matches far more rows than intended.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    minFiles: 2,
    maxFiles: 2,
    action: 'Join two tables',
    intent: 'organize',
    relevance: 45,
  },
  produces: { kinds: ['text/csv', 'text/tab-separated-values'] },
  limits: { maxTextBytes: 5 * 1024 * 1024, maxInputBytes: 5 * 1024 * 1024 },
});
