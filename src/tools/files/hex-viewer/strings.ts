import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/hex-viewer', {
  offset: 'Go to offset',
  offsetHelp: 'Hex with 0x (0x1F0), decimal (496), or negative to count from the end (-16).',
  pageSize: 'Bytes per page',
  columns: 'Bytes per row',
  endian: 'Byte order',
  little: 'Little-endian',
  big: 'Big-endian',
  find: 'Find',
  findAs: 'Find as',
  findHex: 'Hex bytes',
  findText: 'Text',
  findPlaceholder: '50 4B 03 04',

  dropTitle: 'Drop any file to view its bytes',
  dropHint: 'Read in pages, so files of several gigabytes open at once',
  changeFile: 'Open another file',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  findNext: 'Find next',
  cancel: 'Cancel',
  searching: 'Searching',
  searchProgress: (percent: string) => `Searching… ${percent}`,
  bytesTitle: 'Bytes',
  nothingYet: 'No file open',
  nothingYetHint: 'Choose a file to see its bytes in hex and text, page by page.',
  loading: 'Reading',

  pageSummary: (from: string, to: string, total: string) =>
    `Showing bytes ${from} to ${to} of ${total}.`,
  emptyFile: 'The file is empty.',
  dump: (from: string) => `Bytes from ${from}`,
  dataAt: (offset: string) => `Values at ${offset}`,
  notEnoughBytes: 'Past the end of the file',
  found: (offset: string) => `Found at ${offset}.`,
  foundWrapped: (offset: string) => `Found at ${offset}, after wrapping round to the start.`,
  notFound: 'Not found anywhere in the file.',

  badOffset: (text: string) =>
    `“${text}” is not an offset. Use hex with 0x (0x1F0), a decimal number (496) or a negative number to count from the end.`,
  offsetPastEnd: (offset: string, size: string) =>
    `Offset ${offset} is past the end of the file, which has ${size} bytes.`,
  emptyPattern: 'Type something to find.',
  patternTooLong: 'Search for at most 1,024 bytes at a time.',

  int8: 'Int8',
  uint8: 'UInt8',
  int16: 'Int16',
  uint16: 'UInt16',
  int32: 'Int32',
  uint32: 'UInt32',
  int64: 'Int64',
  uint64: 'UInt64',
  float32: 'Float32',
  float64: 'Float64',
  binary: 'Binary (one byte)',
  utf8: 'UTF-8 character',
  notUtf8: 'Not the start of a UTF-8 character',
  controlChar: (code: string) => `Control character ${code}`,
});
