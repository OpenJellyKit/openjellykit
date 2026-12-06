import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('data/parquet-viewer', {
  // Opening the file
  dropTitle: 'Drop a Parquet file here',
  dropHint: 'Only the footer is read when it opens; rows are read a page at a time',
  loadSample: 'Load a sample file',
  sampleName: 'weather-readings.parquet',
  stationHarbour: 'Harbour Point',
  stationRidge: 'Ridge Summit',
  stationValley: 'Valley Farm',
  clear: 'Close file',
  reading: 'Reading the file’s footer…',
  emptyTitle: 'No file open',
  emptyText:
    'Drop a .parquet file to see its schema, row groups and metadata, then page through its rows and save them as CSV.',
  overview: 'Overview',

  // Errors
  notParquet: 'This file is not a Parquet file: it does not start and end with “PAR1”.',
  encrypted:
    'This Parquet file is encrypted (its footer ends with “PARE”). Encrypted files cannot be opened here.',
  damaged: 'This Parquet file could not be read. It may be damaged or cut short.',
  footerTooLong: 'The footer says it is longer than the whole file.',
  badRowCount: 'The row count in the footer is not a usable number.',
  rowCountsDisagree: 'The row counts of the row groups do not add up to the file’s row count.',
  rowsMissing: 'The file holds fewer rows than its footer says.',
  emptyGroup: 'A column in the schema has no values under it.',
  metadataTooLarge: (size: string, max: string) =>
    `This file’s footer is ${size}, more than the ${max} this tool reads.`,
  tooComplex: 'This file nests its values too deeply to be shown.',
  codecUnsupported: (codec: string) =>
    `The rows use ${codec} compression, which this tool cannot decompress. Only uncompressed, Snappy and GZIP columns can be read.`,
  encodingUnsupported: 'The rows use an encoding this tool cannot decode.',
  noReadableColumns: (codecs: string) =>
    `No rows can be shown: every column is compressed with ${codecs}, which this tool cannot decompress. Only uncompressed, Snappy and GZIP columns can be read. The schema, row groups and metadata are complete.`,
  externalOnly: 'No rows can be shown: every column’s data is stored in another file.',
  rowGroupTooLarge: (size: string, max: string) =>
    `These rows sit in a row group of ${size} once decompressed, more than the ${max} this tool decodes at once.`,
  exportTooManyRows: (rows: string, max: string) =>
    `This file has ${rows} rows. The CSV export takes files of up to ${max} rows.`,
  exportTooLarge: (max: string) =>
    `The CSV would be larger than ${max}, the most this tool builds in the browser. Nothing was saved.`,

  // Summary
  summary: (rows: number, columns: number, groups: number) =>
    `${pluralize(rows, 'row')} in ${pluralize(columns, 'column')} and ${pluralize(groups, 'row group')}.`,
  rows: 'Rows',
  columns: 'Columns',
  rowGroups: 'Row groups',
  fileSize: 'File size',
  dataSizes: (compressed: string, uncompressed: string) =>
    `Column data ${compressed}, ${uncompressed} uncompressed`,
  codecBlocked: (codecs: string, columns: string, readable: number) =>
    readable > 0
      ? `Rows of ${columns} cannot be shown: those columns use ${codecs} compression, which this tool cannot decompress. The preview and the CSV hold the other ${pluralize(readable, 'column')}.`
      : `No rows can be shown: the columns use ${codecs} compression, which this tool cannot decompress. Only uncompressed, Snappy and GZIP columns can be read.`,
  externalColumns: (columns: string) =>
    `The data of ${columns} is stored in another file, so those columns are left out of the preview and the CSV.`,
  fileTitle: 'File',
  formatVersion: 'Format version',
  createdBy: 'Written by',
  codecs: 'Compression',
  metadataSize: 'Footer size',
  none: 'None',
  unknown: 'Not recorded',
  schemaTitle: 'Schema',
  columnChunksTitle: 'Column chunks',
  rowGroupsTitle: 'Row groups',
  keyValueTitle: 'Key-value metadata',
  colPath: 'Path',
  colPhysical: 'Physical type',
  colLogical: 'Logical type',
  colRepetition: 'Repetition',
  colCodec: 'Codec',
  colCompressed: 'Compressed',
  colUncompressed: 'Uncompressed',
  colNulls: 'Nulls',
  colEncodings: 'Encodings',
  colGroup: 'Group',
  moreRows: (count: string) => `${count} more not shown.`,
  groupType: 'group',
  repeatedType: (type: string) => `repeated ${type}`,

  // Preview
  dataTitle: 'Rows',
  pageSize: 'Rows per page',
  previous: 'Previous',
  next: 'Next',
  previousLabel: 'Previous page',
  nextLabel: 'Next page',
  goToRow: 'Go to row',
  go: 'Go',
  rowNumber: 'Row',
  showing: (first: number, last: number, total: number) =>
    `Rows ${formatNumber(first)} to ${formatNumber(last)} of ${formatNumber(total)}`,
  noRows: 'This file has no rows.',
  loadingRows: 'Reading rows…',
  nullCell: 'null',
  tableLabel: (first: number, last: number) =>
    `Rows ${formatNumber(first)} to ${formatNumber(last)} of the file`,

  // Export
  exportCsv: 'Save as CSV',
  exporting: 'Writing CSV…',
  cancel: 'Cancel',
  exported: (name: string) => `Saved ${name}.`,
  exportCancelled: 'CSV export cancelled.',
  exportNote:
    'The CSV has a header row of column names. Nulls are empty cells, nested values are JSON and binary values are Base64.',
});
