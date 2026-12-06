import { defineStrings } from '@/lib/strings';

export const s = defineStrings('files/zip-maker', {
  archiveName: 'Archive name',
  archive: 'archive',
  compression: 'Compression',
  normal: 'Normal',
  smallestFileSlower: 'Smallest file (slower)',
  noneFastest: 'None (fastest)',
  createZip: 'Create zip',
  dropTheFilesToZip: 'Drop the files to zip',
  reading: (name: string) => `Reading ${name}`,
  compressing: 'Compressing',
  addAtLeastOneFile: 'Add at least one file.',
  theArchiveCouldNotBe: 'The archive could not be created.',
});
