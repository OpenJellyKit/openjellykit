import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/zip-browser', {
  dropTitle: 'Drop a ZIP archive here',
  dropHint: 'Also .docx, .xlsx, .pptx, .epub and .jar, which are ZIP archives inside',
  loadSample: 'Load a sample archive',
  clear: 'Close archive',
  reading: 'Reading the archive’s directory…',
  inflating: 'Decompressing the entry…',
  emptyTitle: 'No archive open',
  emptyText:
    'Drop an archive to see every folder and file in it, with sizes and dates. Only the directory at the end of the file is read until you preview an entry.',
  contents: 'Contents',
  summary: 'Summary',
  filter: 'Filter by path',
  filterPlaceholder: 'e.g. .png or docs/',
  colName: 'Name',
  colSize: 'Size',
  colPacked: 'Packed',
  colSaved: 'Saved',
  colModified: 'Modified',
  colAction: 'Preview',
  preview: 'Preview',
  previewOf: (path: string) => `Preview ${path}`,
  previewTitle: 'Preview',
  previewEmpty: 'Choose Preview next to a file to look inside it.',
  folder: 'Folder',
  noDate: '—',
  notApplicable: '—',
  showMore: (count: number) => `Show ${count} more`,
  showingOf: (shown: number, total: number) => `Showing ${shown} of ${total} rows.`,
  noMatches: 'No entries match that filter.',
  downloadEntry: 'Download this file',
  imageAlt: (path: string) => `Image ${path} from the archive`,
  textTruncated: (shown: string, total: string) =>
    `Showing the first ${shown} of ${total} characters. Download the file to see the rest.`,
  binaryNote: (count: number) =>
    `This file is not text or an image this browser can show. The first ${count} bytes are shown in hexadecimal.`,
  emptyFile: 'This file is empty.',

  // Summary
  files: 'Files',
  folders: 'Folders',
  unpackedSize: 'Unpacked size',
  packedSize: 'Packed size',
  spaceSaved: 'Space saved',
  archiveSize: 'Archive size',
  archiveComment: 'Archive comment',
  zip64: 'ZIP64 format',
  yes: 'Yes',
  summaryLine: (files: number, folders: number) =>
    `${pluralize(files, 'file')} in ${pluralize(folders, 'folder')}.`,
  encryptedNote: (count: number) =>
    `${pluralize(count, 'entry', 'entries')} ${count === 1 ? 'is' : 'are'} encrypted. Names and sizes are shown, but the contents cannot be previewed.`,
  duplicateNote: (count: number) =>
    `${pluralize(count, 'path')} ${count === 1 ? 'appears' : 'appear'} more than once in this archive. Most programs keep only the last copy when extracting.`,
  prefixNote: (bytes: string) =>
    `The archive starts after ${bytes} of other data, as a self-extracting archive does. Offsets were adjusted to match.`,

  // Errors
  notZip: 'This file is not a ZIP archive.',
  notZipDetail: 'No end-of-archive record was found in its last 64 KB.',
  truncated: 'The archive is incomplete or damaged.',
  truncatedDetail:
    'Its directory points past the end of the file. A partial download looks like this.',
  split: 'This is one part of a split (multi-volume) archive.',
  splitDetail: 'Join the parts with the program that made them, then open the single archive.',
  badDirectory: 'The archive’s directory is damaged.',
  badDirectoryDetail: (index: number) => `Entry ${index} does not start where it should.`,
  tooManyEntries: (limit: string) => `This archive lists more than ${limit} entries.`,
  tooManyEntriesDetail: 'That is more than this tool will list, to keep the page responsive.',
  directoryTooLarge: (limit: string) => `This archive’s directory is larger than ${limit}.`,
  encrypted: 'This entry is encrypted, so it cannot be previewed.',
  unsupportedMethod: (method: string) =>
    `This entry is compressed with ${method}, which this tool cannot decompress.`,
  tooLargeToPreview: (size: string, limit: string) =>
    `This entry is ${size} unpacked. Previews are limited to ${limit}.`,
  badLocalHeader: 'This entry’s data could not be found where the directory says it is.',
  corruptData: 'This entry’s compressed data is damaged.',
  sizeMismatch: 'This entry unpacks to a different size than the directory states.',
  crcMismatch: 'This entry failed its integrity check (CRC-32), so the archive is damaged.',
  methodName: (method: number) =>
    (
      ({
        9: 'Deflate64',
        12: 'bzip2',
        14: 'LZMA',
        93: 'Zstandard',
        95: 'XZ',
        98: 'PPMd',
      }) as Record<number, string>
    )[method] ?? `method ${method}`,

  // Sample archive
  sampleName: 'sample-project.zip',
  sampleReadme:
    '# Field notes\n\nSurvey photos and the tally sheet from the spring count.\n\nEverything here was packed in the browser as a sample.\n',
  sampleCsv:
    'site,species,count\nNorth meadow,Skylark,4\nNorth meadow,Meadow pipit,7\nRiver bend,Grey heron,1\nRiver bend,Kingfisher,2\n',
  sampleTodo: 'Check the river bend counts against last year.\nScan the paper sheets.\n',
});
