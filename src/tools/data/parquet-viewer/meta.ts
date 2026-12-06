import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'parquet-viewer',
  category: 'data',
  title: 'Parquet File Viewer and CSV Exporter',
  description:
    'Open a Parquet file to see its schema, row groups and metadata, page through its rows, and save the whole table as CSV.',
  intro:
    'Look inside a .parquet file without installing anything. The schema appears as a table of column paths with their physical and logical types, followed by each column chunk’s codec, sizes and null count, the row groups, and any key-value metadata the writer left behind.\n\nRows are shown a page at a time, and only the rows of the page on screen are decoded, so a file of millions of rows opens as quickly as a small one. When you need the data elsewhere, save it as CSV: exact decimals, full-precision timestamps and 64-bit integers are written without rounding.',
  keywords: [
    'parquet reader',
    'open parquet file',
    'parquet schema',
    'parquet to csv',
    'apache parquet',
    'row groups',
    'columnar file',
    'inspect parquet metadata',
    'parquet preview',
    'columnar data viewer',
  ],
  related: [
    'data/csv-analyzer',
    'data/csv-sort-filter',
    'data/csv-json-converter',
    'data/csv-validator',
    'files/file-inspector',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Opening a file reads only its footer, which holds the schema and the directory of row groups and column chunks. Nothing else is read until you look at rows.',
    'Each page of the preview reads just the row groups that hold those rows. Uncompressed, Snappy and GZIP columns can be decoded.',
    'A file whose columns use ZSTD, Brotli, LZ4 or LZO still shows its schema, row groups and metadata, and the tool names the codec that keeps its rows from being read.',
    'The CSV export reads the file row group by row group in the background, shows its progress and can be cancelled at any point.',
  ],
  faq: [
    {
      q: 'How are values written in the preview and the CSV?',
      a: 'Decimals are exact, with every digit of their scale (12.30). Dates are YYYY-MM-DD. Timestamps are ISO 8601 with every digit their unit holds, ending in Z when the file marks them as UTC. 64-bit integers keep every digit. Binary values are Base64. Lists, maps and structs are compact JSON. Doubles are written so they read back as the same number.',
    },
    {
      q: 'How are nulls written in the CSV?',
      a: 'As empty cells. The preview shows the word null in italics, so you can tell a null from an empty string there; in the CSV both are empty, which is what spreadsheet programs and most CSV readers expect.',
    },
    {
      q: 'Why can some files not show their rows?',
      a: 'This tool decodes uncompressed, Snappy and GZIP columns. A column compressed with ZSTD, Brotli, LZ4 or LZO is listed with its codec and left out of the preview and the CSV, and the tool says which codec is the cause. Encrypted Parquet files cannot be opened.',
    },
    {
      q: 'How large a file can it open?',
      a: 'Files up to 4 GB, with a footer of up to 64 MB. Rows are decoded one row group at a time, and a row group larger than 512 MB uncompressed is refused. The CSV export takes up to 2,000,000 rows and 256 MB of text.',
    },
    {
      q: 'Is my file uploaded?',
      a: 'No. The file is read in your browser, in slices, and never leaves your device. Closing the tab forgets it.',
    },
  ],
  accepts: {
    kinds: ['application/vnd.apache.parquet'],
    minFiles: 1,
    maxFiles: 1,
    action: 'View rows and schema',
    intent: 'inspect',
    relevance: 95,
    bestFor: ['application/vnd.apache.parquet'],
  },
  produces: { kinds: ['text/csv'] },
  limits: { maxInputBytes: 4 * 1024 * 1024 * 1024 },
});
