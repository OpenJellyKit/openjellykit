import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-metadata-editor', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'Its properties appear below, ready to edit.',
  reading: 'Reading PDF',
  saving: 'Saving',
  propertiesTitle: 'Document properties',
  emptyTitle: 'No PDF open yet',
  emptyText: 'Open a PDF to see and change its title, author and the other fields readers show.',
  title: 'Title',
  author: 'Author',
  subject: 'Subject',
  keywords: 'Keywords',
  keywordsHint: 'Usually separated by commas or semicolons.',
  creator: 'Creator',
  creatorHint: 'The program the document was written in.',
  producer: 'Producer',
  producerHint: 'The program that made the PDF.',
  created: 'Created',
  modified: 'Modified',
  dateHint: 'Such as 2024-03-01 14:05 +01:00. Leave empty to remove.',
  now: 'Use the current time',
  removeXmp: 'Remove the XMP copy of the metadata',
  removeXmpHelp:
    'Some readers show the XMP values instead of the fields above. Removing it makes your edits the only metadata.',
  noXmp: 'This file has no XMP metadata, so the fields above are all of it.',
  hasXmp: 'This file also carries an XMP packet that repeats its metadata.',
  save: 'Make edited copy',
  reset: 'Undo changes',
  unchanged: 'Nothing has been changed yet.',
  saved: (name: string) => `${name} is ready.`,
  download: 'Download',
  // The result bar: what was made.
  copyReady: 'Edited copy ready',
  propertiesRewritten: 'the original file is unchanged',
  fileFacts: (name: string, pages: number) => `${name}, ${pluralize(pages, 'page')}`,
  suffix: 'edited',
  badDate: (label: string, text: string) =>
    `${label}: “${text}” is not a date this tool can read. Write it like 2024-03-01 14:05 +01:00.`,
  impossibleDate: (label: string, text: string) =>
    `${label}: “${text}” is not a real date or time.`,
  zoneNeedsTime: (label: string) => `${label}: a time zone needs a time before it.`,
  tooLong: (label: string, max: number) =>
    `${label} is longer than ${formatNumber(max, 0)} characters.`,
});
