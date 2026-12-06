import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-bookmarks-editor', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'Its bookmarks appear below, ready to edit.',
  reading: 'Reading bookmarks',
  saving: 'Saving',
  emptyTitle: 'No PDF open yet',
  emptyText:
    'Open a PDF to see its bookmarks (the outline readers show beside the pages), then add, rename, nest, reorder or delete them.',
  listTitle: 'Bookmarks',
  fileFacts: (name: string, bookmarks: number, pages: number) =>
    `${name}, ${pluralize(bookmarks, 'bookmark')}, ${pluralize(pages, 'page')}`,
  none: 'This PDF has no bookmarks yet. Add the first one below.',
  add: 'Add bookmark',
  newTitle: 'New bookmark',
  titleOf: (position: number) => `Title of bookmark ${position}`,
  pageOf: (position: number) => `Page of bookmark ${position}`,
  moveUp: (position: number) => `Move bookmark ${position} up`,
  moveDown: (position: number) => `Move bookmark ${position} down`,
  indent: (position: number) => `Nest bookmark ${position} under the one above`,
  outdent: (position: number) => `Move bookmark ${position} out one level`,
  addAfter: (position: number) => `Add a bookmark after bookmark ${position}`,
  remove: (position: number) => `Delete bookmark ${position} and the bookmarks nested in it`,
  expanded: (position: number) => `Bookmark ${position} starts expanded`,
  otherTarget:
    'Links somewhere other than a page of this file, such as a web address. Kept as it is.',
  pointAtPage: 'Point at a page instead',
  level: (depth: number) => `Level ${formatNumber(depth + 1, 0)}`,
  blankTitle: 'Give this bookmark a title.',
  badPage: (pages: number) => `Choose a page from 1 to ${formatNumber(pages, 0)}.`,
  titleTooLong: (max: number) => `Keep the title under ${formatNumber(max, 0)} characters.`,
  showPanel: 'Show the bookmarks panel when the file opens',
  showPanelHelp: 'Asks PDF readers to open their bookmarks sidebar for this file.',
  save: 'Make edited copy',
  reset: 'Undo changes',
  unchanged: 'Nothing has been changed yet.',
  saved: (name: string) => `${name} is ready.`,
  download: 'Download',
  truncated: (shown: number) =>
    `This PDF has more bookmarks than this tool reads. Only the first ${formatNumber(shown, 0)} are shown, and saving keeps only those.`,
  tooMany: (max: number) => `A PDF edited here can hold up to ${formatNumber(max, 0)} bookmarks.`,
  couldNotRead: 'This file could not be read as a PDF.',
  damaged:
    'It may be damaged, or not a PDF at all. Opening it in a PDF reader and saving a fresh copy may repair it.',
  encrypted: 'This PDF is encrypted.',
  encryptedHelp:
    'This tool cannot change an encrypted PDF. Remove the protection first, then try again.',
  noPages: 'This PDF has no pages for a bookmark to point at.',
  untitled: 'Untitled',
  suffix: '-bookmarks',
});
