import { defineStrings } from '@/lib/strings';

export const s = defineStrings('files/file-compare', {
  hashes: 'Show SHA-256 of each file',
  firstFile: 'First file',
  secondFile: 'Second file',
  dropFirst: 'Drop the first file',
  dropSecond: 'Drop the second file',
  anyType: 'Any type, any size up to the limit',
  replaceFile: (name: string) => `Replace ${name}`,
  removeFile: (name: string) => `Remove ${name}`,
  swapFiles: 'Swap the two files',
  result: 'Result',
  comparing: 'Comparing the files',
  percent: (value: number) => `${value}%`,
  nothingYet: 'Nothing to compare yet',
  addTwoFiles:
    'Add one file on each side. They are read side by side and compared byte by byte, on this device.',
  couldNotRead:
    'One of the files could not be read. It may have been moved, deleted or changed since you chose it.',
  identical: 'The files are identical: every byte matches.',
  different: (offset: string) => `The files differ. The first difference is at byte ${offset}.`,
  oneIsPrefix: (offset: string) =>
    `The shorter file matches the start of the longer one; they part at byte ${offset}, where the shorter one ends.`,
  firstDifference: 'First difference (byte)',
  differingBytes: 'Differing bytes',
  ofTheSameLength: 'Across the whole length',
  inTheSharedPart: 'In the length both files share',
  sizeDifference: 'Size difference',
  bytesUnit: 'bytes',
  aroundFirstDifference: (start: string) => `Bytes from offset ${start}`,
  endOfFile: '(end of file)',
  bracketNote:
    'The byte in [brackets] is the first one that differs. Offsets count from zero, so byte 0 is the first byte of the file.',
  sizeOf: (name: string) => `Size of ${name}`,
  hashOf: (name: string) => `SHA-256 of ${name}`,
  bytes: (pretty: string, exact: number) => `${pretty} (${exact.toLocaleString('en-US')} bytes)`,
});
