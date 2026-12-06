import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'html-table-generator',
  category: 'code',
  title: 'HTML Table Generator',
  description:
    'Turn pasted spreadsheet cells or CSV into clean, accessible HTML table code, with a header row, caption and optional styling.',
  intro:
    'Copy a range of cells from a spreadsheet, or paste or type CSV, and this tool writes the HTML for it: a thead with proper column headers, a tbody, an optional caption, and every cell escaped so that characters like < and & show up as text.\n\nChoose plain markup to style with your own CSS, or add borders and striped rows, either as a small style block or as inline styles that survive email clients and content editors. A live preview shows the table as it will look.',
  keywords: [
    'csv to html',
    'html table code',
    'table markup',
    'spreadsheet to html',
    'excel to html table',
    'table maker',
    'html table builder',
    'email table',
  ],
  related: [
    'text/markdown-table-generator',
    'code/ascii-table',
    'data/csv-formatter',
    'code/html-formatter',
    'code/html-entity-encoder',
    'data/csv-json-converter',
  ],
  howItWorks: [
    'The data is read as delimited text with full CSV quoting, so a cell can contain commas, quotes or line breaks. The separator is detected from the first lines unless you choose one.',
    'Rows with fewer cells than the widest one are padded with empty cells, so the table stays rectangular. Spaces around each cell are trimmed.',
    'Header cells are written as th with scope="col", which lets screen readers announce the column for each cell. A caption names the table for everyone.',
    'Every cell and the caption are escaped, so pasted text can never turn into tags or scripts in your page.',
  ],
  faq: [
    {
      q: 'How big a table can it make?',
      a: 'Up to 1,000 rows and 50 columns from up to 200,000 characters of data. Anything beyond that is left out, with a note saying so. A larger table usually reads better split up or as a downloadable file.',
    },
    {
      q: 'Should I use inline styles or the style block?',
      a: 'The style block keeps the markup short and is easy to restyle. Choose inline styles for HTML email and for editors that strip style blocks, since every cell then carries its own borders and colors.',
    },
    {
      q: 'Can I edit the cells in a grid?',
      a: 'Edit them in the data box, which works like a CSV file: one row per line, cells separated by commas. For larger edits it is quickest to change the spreadsheet and paste again.',
    },
    {
      q: 'Is my data uploaded?',
      a: 'No. The table is built on this page and nothing you paste leaves your browser or is stored.',
    },
  ],
  produces: { kinds: ['text/html'] },
});
