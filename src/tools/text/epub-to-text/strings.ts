import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/epub-to-text', {
  format: 'Save as',
  plainText: 'Plain text',
  markdown: 'Markdown',
  split: 'Files',
  oneFile: 'One file',
  perChapter: 'One per chapter',
  splitHelp: 'One file per chapter comes as a zip when you download them all.',
  action: 'Extract text',
  dropTitle: 'Drop an EPUB book here',
  reading: 'Reading the book',
  notEpub: 'This is not an EPUB book.',
  notEpubDetail:
    'An EPUB is a zip archive with a META-INF/container.xml file, and this file has none.',
  damaged: 'This book could not be opened.',
  damagedDetail: 'Its archive appears to be damaged or incomplete.',
  noPackage: 'This book is missing its package file, so its chapters cannot be found.',
  noPackageDetail: (path: string) =>
    `The container points to ${path}, which is not in the archive.`,
  protectedBook: 'This book is protected with DRM.',
  protectedDetail:
    'Its chapters are encrypted, so their text cannot be read here. Only DRM-free EPUB files can be converted.',
  noChapters: 'This book lists no chapters to read.',
  noText: 'This book contains no text to extract.',
  noTextDetail: 'Its pages may be images only, such as a scanned book or a comic.',
  tooLarge: 'This book is too large to unpack here.',
  tooLargeDetail: 'Its text files would take more memory than this tool allows.',
  byline: (authors: string) => `by ${authors}`,
  authorList: (first: string, last: string) => `${first} and ${last}`,
});
