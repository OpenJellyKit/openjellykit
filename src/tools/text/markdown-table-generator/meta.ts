import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'markdown-table-generator',
  category: 'text',
  title: 'Markdown Table Generator',
  description:
    'Turn CSV or cells pasted from a spreadsheet into a Markdown table, with aligned columns and the alignment you choose.',
  intro:
    'Writing a Markdown table by hand means counting bars and dashes. Here you paste the data instead: copy a range of cells from a spreadsheet, or type or paste comma-separated values, and get a table ready for a README, a pull request, a wiki or any editor that reads GitHub-style Markdown.\n\nThe columns are padded so the table reads well as plain text too, with Chinese, Japanese, Korean and emoji counted at their real width. Bars inside a cell are escaped and line breaks become <br>, so the table never falls apart. Rows with missing cells are filled out, and you are told when that happens.',
  keywords: [
    'csv to markdown',
    'excel to markdown',
    'spreadsheet to markdown',
    'markdown table',
    'gfm table',
    'github table',
    'readme table',
    'tsv to markdown',
    'table formatter',
  ],
  related: [
    'text/markdown-preview',
    'text/markdown-formatter',
    'text/markdown-editor',
    'text/join-split-lines',
    'text/markdown-to-html',
  ],
  howItWorks: [
    'The text is read as CSV: quoted cells may hold commas and line breaks, and the delimiter (comma, tab, semicolon or bar) is detected from the first lines unless you choose one. Rows with no text in any cell are left out.',
    'Each cell is trimmed, a bar in it is written as \\| and a line break as <br>, which is how GitHub-style Markdown keeps them inside one cell.',
    'Every row gets as many cells as the widest one. The second line of the table sets the alignment with colons, and with lining up on, cells are padded with spaces to the widest entry in their column.',
  ],
  faq: [
    {
      q: 'How do I copy a table from Excel or Google Sheets?',
      a: 'Select the cells, copy them and paste them here. Spreadsheets copy cells separated by tabs, which the tool detects; the first row becomes the header.',
    },
    {
      q: 'What if my data has no header row?',
      a: 'Turn off "First row is the header". Markdown tables must have a header, so the columns are then headed "Column 1", "Column 2" and so on, ready for you to rename.',
    },
    {
      q: 'Can each column have its own alignment?',
      a: 'The alignment you choose applies to every column. To change one column, edit the colons in the second line of the result: :--- is left, :---: is center and ---: is right.',
    },
    {
      q: 'How big a table can it make?',
      a: 'It takes up to 2 MB of text, which is tens of thousands of rows. Most Markdown viewers become slow long before that.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values', 'text/plain'],
    maxFiles: 1,
    action: 'Make a Markdown table',
    intent: 'convert',
    relevance: 35,
  },
  produces: { kinds: ['text/markdown'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
