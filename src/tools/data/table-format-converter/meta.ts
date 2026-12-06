import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'table-format-converter',
  category: 'data',
  title: 'Table Format Converter',
  description:
    'Convert a table between CSV, TSV, Markdown, HTML, JSON, LaTeX and text tables drawn with lines, keeping every cell exactly as written.',
  intro:
    'Paste a table in one format and get it back in another: a spreadsheet export as a Markdown table for a README, a database console result as CSV, a JSON array as a LaTeX tabular for a paper, or an HTML table as a neat text table for a code comment.\n\nThe input format is detected from its shape, or you can choose it. Cells stay exactly as written: nothing is turned into numbers or dates, and every format escapes what it must (pipes in Markdown, ampersands and percent signs in LaTeX, angle brackets in HTML), so the result reads back to the same cells.',
  keywords: [
    'csv to markdown',
    'markdown table',
    'latex table',
    'html table',
    'ascii table',
    'tsv',
    'convert table',
    'readme table',
    'tabular',
    'box drawing',
  ],
  related: [
    'data/html-table-to-csv',
    'data/csv-json-converter',
    'data/csv-to-tsv',
    'data/csv-formatter',
    'data/csv-pivot-table',
  ],
  howItWorks: [
    'The input is read as CSV, TSV, a Markdown pipe table, HTML, a JSON array, a LaTeX tabular or a text table drawn with | and - (as MySQL and psql print them) or with box-drawing lines.',
    'Markdown tables, HTML heading cells and JSON object keys mark the header row by themselves. For other formats, the "First row is a header" switch decides.',
    'Merged HTML cells are repeated across the rows and columns they cover, and LaTeX \\multicolumn cells are followed by empty cells, so every row has the same width.',
    'Markdown and text tables are padded so the columns line up in a monospaced font, counting wide characters such as Chinese and emoji as two columns.',
  ],
  faq: [
    {
      q: 'Are numbers converted in JSON output?',
      a: 'No. Every cell is written as a string, exactly as it appeared, so leading zeros, codes and dates survive. Use the CSV to JSON converter if you want numbers and true/false typed.',
    },
    {
      q: 'What happens with several tables in one HTML page?',
      a: 'Only the first is converted, and the result says how many there were. HTML Table to CSV Extractor takes every table at once.',
    },
    {
      q: 'Can a text table hold line breaks or pipes inside a cell?',
      a: 'No. A row of a text table is a single line, so line breaks inside cells become spaces, and a | inside a cell cannot be told apart from a column border when reading one back.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The input can be up to 5 MB of text and the table up to 2 million cells. Everything happens in your browser; nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: [
      'text/csv',
      'text/tab-separated-values',
      'text/markdown',
      'text/html',
      'application/json',
    ],
    maxFiles: 1,
    action: 'Convert table format',
    intent: 'convert',
    relevance: 30,
    text: ['csv', 'markdown', 'html'],
  },
  produces: {
    kinds: [
      'text/csv',
      'text/tab-separated-values',
      'text/markdown',
      'text/html',
      'application/json',
      'text/plain',
    ],
  },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
