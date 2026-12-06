import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/file-splitter-joiner', {
  mode: 'Mode',
  split: 'Split',
  join: 'Join parts',
  partSize: 'Part size',
  unit: 'Unit',
  kb: 'KB',
  mb: 'MB',
  gb: 'GB',
  unitHelp: '1 MB here is 1,048,576 bytes, as on most systems.',
  checksum: 'Write a SHA-256 checksum file',
  checksumHelp: 'Lets anyone check that the parts rejoin into the exact original.',
  action: 'Split or join',
  dropTitle: 'Drop a file to split, or its parts to join',
  dropHint: 'Parts named file.001, file.002… are put in order for you.',
  hashing: (name: string) => `Computing the checksum of ${name}`,
  emptyFile: (name: string) => `${name} is empty, so there is nothing to split.`,
  notLarger: (name: string) =>
    `${name} is no larger than one part, so splitting it would give a single part. Choose a smaller part size.`,
  tooManyParts: (name: string, count: string) =>
    `${name} would make ${count} parts, more than the 9,999 allowed. Choose a larger part size.`,
  noParts: 'Add the parts to join. A checksum file on its own has nothing to check.',
  missingPart: (name: string) => `Part ${name} is missing. Add every part to rebuild the file.`,
  duplicatePart: (name: string) => `Part ${name} was added twice. Remove one of the copies.`,
  mixedSets: 'These parts come from different files. Join the parts of one file at a time.',
  checksumMismatch: (name: string) =>
    `The joined ${name} does not match its checksum file: a part is damaged, missing or from another file.`,
  checksumNotFound: (name: string) =>
    `The checksum file has no line for ${name}, so it could not be checked.`,
});
