import { defineStrings } from '@/lib/strings';

export const s = defineStrings('files/zip-extractor', {
  extractAgain: 'Extract again',
  dropAZipArchiveHere: 'Drop a zip archive here',
  unpacking: 'Unpacking',
  thisIsNotAZip: 'This is not a zip archive.',
  zipFilesBeginWith: 'Zip files begin with the letters "PK". This file does not.',
  itContainsMoreThanFiles: (maxFiles: number) => `it contains more than ${maxFiles} files`,
  itsContentsAreLarger: 'its contents are larger than this tool will unpack',
  thisArchiveCouldNotBe: 'This archive could not be opened.',
  itAppearsToBe: 'It appears to be damaged or incomplete.',
  thisArchiveIsToo: 'This archive is too large to unpack here.',
  extractionStoppedBecause: (overLimit: string) => `Extraction stopped because ${overLimit}.`,
  thisArchiveIsEmpty: 'This archive is empty.',
  itListsMoreThanEntries: (maxEntries: number) => `it lists more than ${maxEntries} entries`,
  passwordProtected: 'This archive is password protected.',
  encryptedCannotBeOpened: 'Encrypted archives cannot be opened here.',
  unsupportedCompression: 'It uses a compression method that is not supported.',
  notEnoughMemory: 'there is not enough free memory to hold its contents',
});
