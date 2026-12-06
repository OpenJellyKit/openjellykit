import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-to-pdf',
  category: 'pdf',
  title: 'CSV to PDF Converter',
  description:
    'Turn a CSV or TSV file into a tidy PDF table you can print or send, with the header row repeated on every page and shaded rows.',
  intro:
    'Choose a CSV or TSV file, such as an export from a bank, a shop or a database, and get a PDF table that is easy to read on paper. The first line is taken as the header row: it is printed in bold and repeated at the top of every page, so a long list stays readable. Rows are shaded alternately, numbers line up on the right, and long text wraps inside its column.\n\nThe delimiter is detected (comma, semicolon, tab or pipe) and can be set by hand, and quoted fields may hold commas and line breaks. A file with many columns turns the page sideways, then shrinks the type, then continues the extra columns on further pages with the first column repeated.',
  keywords: [
    'print csv',
    'csv file to pdf',
    'tsv to pdf',
    'export list to pdf',
    'csv table',
    'printable table',
    'semicolon csv',
    'tab separated values',
  ],
  faq: [
    {
      q: 'What is a header row, and what if my file has none?',
      a: 'The header row is the first line, holding column names such as Date or Amount. It is printed in bold at the top of every page. If your file starts straight with data, set Header rows to None; if the names take two lines, choose 2.',
    },
    {
      q: 'My file uses semicolons, or opens as one long column. Will it work?',
      a: 'Yes. The delimiter is guessed from the first lines of the file, and comma, semicolon, tab and pipe are recognised. If the guess is wrong, choose the delimiter under the options and the summary updates before you make the PDF.',
    },
    {
      q: 'Which text encodings are read?',
      a: 'UTF-8 and UTF-16, with or without a byte order mark. A file that is not valid UTF-8 is read as Windows-1252, the usual encoding of older Western European exports, and the summary says so. Accents, Greek and Cyrillic print as they are. Chinese, Japanese, Korean and emoji have no glyphs in the PDF’s font, so they are left out and listed. Arabic, Hebrew and Indian scripts need text shaping this tool does not do, so a file holding them is refused, naming the first cell.',
    },
    {
      q: 'What happens when the file has too many columns for the page?',
      a: 'The page turns to landscape, then the type shrinks to no less than 6 pt. Columns that still do not fit continue on extra pages, with the first column repeated so each row can still be followed. You can also keep the type size and split straight away.',
    },
    {
      q: 'How big a file can it take?',
      a: 'Up to 25 MB, 50,000 rows, 200 columns, a million cells (rows times columns) and three million characters, in a PDF of up to 2,000 pages. A larger file is refused with a message before anything is laid out. Nothing is uploaded; the PDF is made in your browser.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Print as a PDF table',
    intent: 'convert',
    relevance: 45,
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/excel-to-pdf', values: { zebra: true } },
});
