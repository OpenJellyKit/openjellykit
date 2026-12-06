import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders pdf/pdf-table-extractor starting on CSV output.
 * Every claim below is about what the host does when it saves CSV: one file
 * per table (zipped when there are several), RFC 4180 with commas and CRLF,
 * UTF-8 without a byte-order mark, tables on different pages kept apart.
 */
export default defineTool({
  slug: 'pdf-to-csv',
  category: 'pdf',
  title: 'PDF to CSV Table Converter',
  description:
    'Turn the tables in a text-based PDF into CSV files, one per table, after checking their columns against the page and fixing them with column guides.',
  intro:
    'Copying a table out of a PDF usually gives you one long column or lines in the wrong order, because the file only knows where each word sits. Here the tables are rebuilt from those positions: open a PDF that has real text in it, press Find tables, and every table found is shown with its page and its dashed column guides. Where two columns ran together, move or add a guide and watch the cells regroup in the table preview.\n\nA single table downloads as one CSV named after your PDF. Several tables download as a zip holding one CSV per table, named by page and table number, for example invoice-page-2-table-1.csv. Each table also has its own button to save just that one.',
  keywords: [
    'tabular data from pdf',
    'convert pdf table',
    'bank statement csv export',
    'pdf to spreadsheet',
    'export data from pdf',
    'comma separated values',
    'pdf columns',
    'invoice to csv',
  ],
  related: [
    'pdf/ocr-pdf',
    'data/csv-to-xlsx',
    'data/csv-delimiter-converter',
    'data/csv-studio',
    'pdf/pdf-to-text',
  ],
  faq: [
    {
      q: 'What exactly is inside the CSV files?',
      a: "Cells are separated by commas, every row ends with CRLF, and the text is UTF-8 with no byte-order mark. A cell holding a comma, a double quote or a line break is wrapped in double quotes, with each quote inside it doubled, so it stays one cell. Empty cells stay empty, so every row of a table has the same number of fields. The first row is the table's own first row, usually its headings.",
    },
    {
      q: 'Are numbers, dates and amounts changed?',
      a: 'No. The file holds the characters printed on the page: 1,234.50 stays 1,234.50 (quoted, so its comma does not split it), 03/04/2025 is not rewritten as another date, a reference such as 00712 keeps its leading zeros, and currency and percent signs stay. By default, text beginning with =, +, - or @ gets an apostrophe in front, so a spreadsheet shows it instead of calculating it. Amounts such as -42.50 are not touched, and the option can be switched off before saving.',
    },
    {
      q: 'What happens to wrapped text and headings over several columns?',
      a: "When a cell's text runs onto a second line, the lines are joined with a space, or run together where a line ends in a letter and a hyphen; or keep the line breaks, and the cell is quoted with them inside. A heading that spans several columns is not repeated in each: every word of it goes into the column it sits over, so a long heading can be split between neighbouring cells. Rows that were read wrongly can be split or joined before saving.",
    },
    {
      q: 'Will a table that runs over several pages become one file?',
      a: 'No. Each page is read on its own, so a table continued on the next page is saved as one CSV per page, in page order and named with the page number. Join them afterwards by pasting the rows of the later files under the first, leaving out repeated headings.',
    },
    {
      q: 'Why does it say my PDF has no text?',
      a: 'Cells are filled from the words stored in the PDF, and a scanned page stores only an image of the paper. If none of the chosen pages has words, the search stops with that message; if only some are scans, those pages are marked and the rest are still read. Add a text layer with the OCR tool on this site, then open the new PDF here.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Convert to CSV',
    intent: 'convert',
    relevance: 58,
    demoteWhen: ['encrypted', 'scanned'],
  },
  produces: { kinds: ['text/csv'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
  preset: { of: 'pdf/pdf-table-extractor', values: { output: 'csv' } },
});
