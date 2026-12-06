import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/dummy-file-generator', {
  amount: 'Size',
  unit: 'Unit',
  unitB: 'bytes',
  unitKB: 'KB (1,000 bytes)',
  unitKiB: 'KiB (1,024 bytes)',
  unitMB: 'MB (1,000,000 bytes)',
  unitMiB: 'MiB (1,048,576 bytes)',
  unitGB: 'GB (10⁹ bytes)',
  unitGiB: 'GiB (2³⁰ bytes)',
  fill: 'Fill with',
  zeros: 'Zeros',
  random: 'Random bytes',
  text: 'Repeated text',
  pattern: 'Text to repeat',
  patternHelp: 'Written as UTF-8 and repeated until the size is reached; the last copy may be cut.',
  defaultPattern: 'The quick brown fox jumps over the lazy dog.\n',
  name: 'File name',
  namePlaceholder: 'Leave empty for a name that states the size',
  optionsTitle: 'File',
  exactSize: (bytes: string) => `Exactly ${bytes} bytes.`,
  create: 'Create file',
  saveToDisk: 'Save straight to disk',
  saveToDiskHint:
    'This browser can write the file to disk as it is made, so it never has to fit in memory.',
  cancel: 'Cancel',
  working: (done: string, total: string) => `Writing ${done} of ${total}`,
  created: (name: string, size: string) => `${name} is ready: ${size}.`,
  saved: (name: string, size: string) => `${name} was saved: ${size}.`,
  download: 'Download',
  resultTitle: 'Result',
  emptyHint: 'Choose a size and a fill, then create the file.',
  emptyTitle: 'No file yet',
  memoryWarning:
    'A file this large is built in memory before it is saved, which can be slow and may fail on a phone.',
  needsDisk:
    'Files over 1 GiB are written straight to disk, which this browser cannot do. Choose 1 GiB or less, or use a desktop version of Chrome or Edge.',
  needsDiskChromium: 'Files over 1 GiB are written straight to disk: use Save straight to disk.',

  badSize: 'Enter a size of zero or more.',
  notWholeBytes: (bytes: string) => `That is ${bytes} bytes. A file holds a whole number of bytes.`,
  tooLarge: 'This tool makes files of up to 256 GiB.',
  emptyPattern: 'Enter some text to repeat.',
  patternTooLong: 'The text to repeat can be at most 64 KB.',
  diskFailed: 'The file could not be written to disk. Check the free space and try again.',
});
