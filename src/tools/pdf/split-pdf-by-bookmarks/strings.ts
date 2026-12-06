import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/split-pdf-by-bookmarks', {
  level: 'Bookmark level',
  levelHelp: '1 splits at the top-level bookmarks only; 2 also at the bookmarks nested under them.',
  front: 'Keep pages before the first bookmark',
  frontHelp: 'They become a file of their own; turned off, they are left out.',
  action: 'Split by bookmarks',
  zipName: 'bookmark-sections.zip',
  dropTitle: 'Drop a PDF with bookmarks here',
  reading: 'Reading PDF',
  fileOf: (value: number, total: number) => `File ${value} of ${total}`,
  summary: (pages: number, bookmarks: number) =>
    `${pluralize(pages, 'page')}, ${pluralize(bookmarks, 'top-level bookmark')}`,
  frontMatter: 'Before first bookmark',
  untitled: 'Untitled',
  noBookmarks: 'This PDF has no bookmarks.',
  noBookmarksDetail:
    'Bookmarks are the outline a PDF reader shows in its side panel. Split by page range instead.',
  noUsableBookmarks: 'None of this PDF’s bookmarks point to one of its pages.',
  noUsableBookmarksDetail:
    'They may link to web addresses or other files, which cannot mark where a section starts.',
  tooManyBookmarks: (limit: number) =>
    `This PDF has more than ${limit.toLocaleString('en')} bookmarks.`,
  tooManyBookmarksDetail: 'Split it into smaller parts by page range first.',
  levelRange: 'The bookmark level must be a whole number from 1 to 9.',
});
