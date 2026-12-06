import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/remove-pdf-metadata', {
  action: 'Remove metadata',
  zipName: 'cleaned-pdfs.zip',
  dropTitle: 'Drop PDFs here',
  reading: 'Reading PDF',
  cleaning: 'Removing metadata',
  saving: 'Saving the cleaned copy',
  suffix: 'clean',
  nothingFound: 'No metadata found',
  infoFields: (count: number) => pluralize(count, 'info field'),
  xmp: (count: number) => pluralize(count, 'XMP packet'),
  documentId: 'document ID',
  privateData: (count: number) => pluralize(count, 'app data entry', 'app data entries'),
  unreferenced: (count: number) => pluralize(count, 'leftover object'),
  found: (parts: string[]) => `Found: ${parts.join(', ')}`,
});
