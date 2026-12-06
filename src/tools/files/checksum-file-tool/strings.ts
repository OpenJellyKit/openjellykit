import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('files/checksum-file-tool', {
  // Options
  mode: 'Task',
  modeCreate: 'Create a list',
  modeVerify: 'Check against a list',
  algorithm: 'Algorithm',
  style: 'Line format',
  styleGnu: 'hash  name',
  styleBsd: 'ALG (name) = hash',
  styleHelp:
    'The first is the usual layout of SHA256SUMS and MD5SUMS files; the second is the tagged BSD form.',

  // Layout
  files: 'Files',
  dropCreate: 'Drop the files to list',
  dropVerify: 'Drop the files to check',
  dropHint: 'Files are read on this device in chunks and never uploaded.',
  filesHeld: (count: number, size: string) => `${pluralize(count, 'file')}, ${size} in all`,
  clearAll: 'Clear all files',
  list: 'Checksum list',
  listHelp: 'Paste a SHA256SUMS, MD5SUMS or similar list, or open the file.',
  openList: 'Open a checksum list',
  openListHint: 'A list file dropped with the files is opened here too.',
  listFrom: (name: string) => `Opened from ${name}.`,
  create: 'Create checksum list',
  verify: 'Check files',
  cancel: 'Cancel',
  hashing: 'Hashing',
  hashingProgress: (file: number, files: number, percent: number) =>
    `File ${file} of ${files}, ${percent}%`,
  result: 'Result',
  nothingYet: 'Nothing yet',
  createHint: 'Add files, choose an algorithm, then create the list.',
  verifyHint: 'Add the files and their checksum list, then check them.',
  downloadReport: 'Download report',
  cancelled: 'Stopped. Nothing was kept from the unfinished run.',
  listTooLarge: (name: string) => `${name} is too large to be a checksum list.`,
  listUnreadable: (name: string) => `${name} could not be read.`,

  // Errors
  addFilesFirst: 'Add at least one file to list.',
  addFilesToCheck: 'Add the files the list describes.',
  noListYet: 'Paste or open a checksum list first.',
  couldNotRead: (name: string) => `${name} could not be read.`,
  readAgain: 'It may have been moved or deleted since it was added. Add it again and retry.',
  engineUnavailable:
    'This browser could not start the hashing engine, which needs WebAssembly. Try an up-to-date browser.',
  noChecksumLines: 'No checksum lines were found in that list.',
  notAList:
    'Lines look like "hash  name" or "SHA256 (name) = hash", with a hash of 32, 40, 64, 96 or 128 hexadecimal digits.',
  tooManyEntries: (max: string) =>
    `That list has more than ${max} lines. Split it and check it in parts.`,

  // Results
  statusMatch: 'Matches',
  statusChanged: 'Changed',
  statusUnreadable: 'Could not be read',
  statusMissing: 'Missing from batch',
  statusUnlisted: 'Not in the list',
  summaryAllMatch: (count: number) =>
    count === 1 ? 'The file matches the list.' : `All ${count} files match the list.`,
  summaryFailed: (changed: number, unreadable: number, listed: number) =>
    unreadable
      ? `${changed} of ${listed} listed files changed and ${unreadable} could not be read.`
      : `${changed} of ${listed} listed ${listed === 1 ? 'file has' : 'files have'} changed.`,
  summaryMissing: (match: number, missing: number) =>
    `${match} ${match === 1 ? 'file matches' : 'files match'}; ${pluralize(missing, 'listed file')} ${missing === 1 ? 'is' : 'are'} not in the batch.`,
  summaryUnlisted: (match: number, unlisted: number) =>
    `Every listed file matches (${match}); ${pluralize(unlisted, 'file')} in the batch ${unlisted === 1 ? 'is' : 'are'} not in the list.`,
  conflicting: (count: number, names: string) =>
    `${pluralize(count, 'name')} ${count === 1 ? 'is' : 'are'} listed twice with different checksums, so one of those lines cannot match: ${names}.`,
  malformedLines: (count: number, lines: string) =>
    `${pluralize(count, 'line')} could not be read as a checksum and ${count === 1 ? 'was' : 'were'} skipped (line ${lines}${count > 10 ? '…' : ''}).`,
  repeated: (count: number) =>
    `${pluralize(count, 'line')} repeated word for word ${count === 1 ? 'was' : 'were'} counted once.`,
  signatureNotChecked:
    'The list carries a PGP signature. This tool reads the checksums inside it but does not check the signature.',
  resultsTitle: 'Each file',
  columnResult: 'Result',
  columnName: 'Name',
  columnLine: 'Line',
  tableTruncated: (shown: string, total: string) =>
    `Showing the first ${shown} of ${total}, problems first. The report has every one.`,
  reportLine: (name: string, word: string) => `${name}: ${word}`,
  reportMatch: 'OK',
  reportChanged: 'FAILED',
  reportUnreadable: 'FAILED open or read',
  reportMissing: 'MISSING',
  reportUnlisted: 'NOT LISTED',
  reportDigests: (expected: string, actual: string) =>
    `  expected ${expected}\n  actual   ${actual}`,

  statFiles: 'Files',
  statSize: 'Total size',
  statAlgorithm: 'Algorithm',
  createdSummary: (files: number, size: string, algorithm: string) =>
    `${algorithm} checksums for ${pluralize(files, 'file')} (${size}).`,
  repeatedNames: (count: number, names: string) =>
    `${pluralize(count, 'name')} ${count === 1 ? 'appears' : 'appear'} more than once, so a checker cannot tell those files apart: ${names}.`,
  previewTruncated: (shown: string, total: string) =>
    `Showing the first ${shown} of ${total} lines. The download has every line.`,
  download: (name: string) => `Download ${name}`,
});
