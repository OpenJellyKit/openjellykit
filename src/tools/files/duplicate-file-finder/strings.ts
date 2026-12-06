import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('files/duplicate-file-finder', {
  skipEmpty: 'Skip empty files',
  skipHidden: 'Skip hidden files',
  files: 'Files',
  dropTitle: 'Drop files or a folder',
  dropHint: 'Everything stays on this device. Only files that share a size are read.',
  chooseFolder: 'Choose a folder',
  clearAll: 'Clear all files',
  filesHeld: (count: number, size: string) => `${pluralize(count, 'file')}, ${size} in all`,
  readingFolder: 'Reading the folder',
  folderUnreadable: 'That folder could not be read. Try choosing it with the button instead.',
  results: 'Duplicates',
  hashing: 'Hashing files',
  hashingProgress: (file: number, files: number) => `File ${file} of ${files}`,
  nothingYet: 'No files yet',
  addFiles:
    'Add a folder or a set of files. Files of different sizes cannot be identical, so only files that share a size are hashed.',
  needTwo: 'Add at least two files to look for duplicates.',
  downloadReport: 'Download report (CSV)',
  couldNotReadFile:
    'This file could not be read. It may have been moved, deleted or changed since you chose it.',
  reclaimable: 'Space taken by extra copies',
  ifYouKeepOne: 'Freed by keeping one of each',
  groupsLabel: 'Duplicate groups',
  extraCopies: 'Extra copies',
  filesScanned: 'Files scanned',
  hashedHint: (count: number) => `${pluralize(count, 'file')} hashed`,
  duplicateFiles: 'Identical files, grouped',
  groupColumn: 'Group',
  fileColumn: 'File',
  sizeColumn: 'Size',
  truncated: (rows: number) =>
    `Only the first ${rows.toLocaleString('en-US')} rows are shown. The CSV report lists every file.`,
  skipped: (count: number) =>
    `${pluralize(count, 'file')} skipped because ${count === 1 ? 'it is' : 'they are'} empty or hidden. Change the options to include them.`,
  unreadable: (count: number, names: string) =>
    `${pluralize(count, 'file')} could not be read and ${count === 1 ? 'was' : 'were'} left out: ${names}.`,
  found: (groups: number, copies: number, size: string) =>
    `Found ${pluralize(groups, 'group')} of identical files: ${pluralize(copies, 'extra copy', 'extra copies')}, taking ${size}.`,
  noneFound: (count: number) => `No duplicates among ${pluralize(count, 'file')}.`,
});
