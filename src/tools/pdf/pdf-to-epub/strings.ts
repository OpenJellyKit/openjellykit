import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-to-epub', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'One text-based PDF. It is read in this browser and never uploaded.',
  loadingEngine: 'Loading PDF engine',
  readingPage: (page: number, total: number) => `Reading page ${page} of ${total}`,
  cancel: 'Cancel',
  detailsTitle: 'Book details',
  title: 'Title',
  titleHint: 'Taken from the PDF where it has one, otherwise from the file name.',
  author: 'Author',
  authorHint: 'Taken from the PDF where it has one. Leave empty if there is none.',
  language: 'Language',
  languageHint:
    'A language code such as en, fr or pt-BR. E-readers use it to choose a voice, fonts and hyphenation.',
  chapters: 'Chapters from',
  chaptersAuto: 'Best available',
  chaptersBookmarks: 'Bookmarks',
  chaptersHeadings: 'Headings',
  chaptersPages: 'Pages',
  chaptersHelp:
    'Best available uses the bookmarks if the PDF has them, then headings (short text set clearly larger than the body), then a fixed number of pages.',
  pagesPerChapter: 'Pages per chapter',
  dropRunning: 'Drop page numbers, running headers and footers',
  dropRunningHelp:
    'Removes a line at the top or bottom of a page when it is only a page number, or when the same words (numbers aside) sit there on at least 3 pages and one page in five. Text set larger than the body is never removed, and a page never loses all its text this way.',
  make: 'Make EPUB',
  making: 'Making the EPUB',
  fileFacts: (name: string, pages: number) => `${name}, ${pluralize(pages, 'page')}`,
  resultTitle: 'Your EPUB',
  download: (name: string) => `Download ${name}`,
  summaryBookmarks: (chapters: number) => `${pluralize(chapters, 'chapter')}, from the bookmarks.`,
  summaryHeadings: (chapters: number) => `${pluralize(chapters, 'chapter')}, from the headings.`,
  summaryPages: (chapters: number) => `${pluralize(chapters, 'chapter')}, by page ranges.`,
  noBookmarks: 'This PDF has no usable bookmarks, so the chapters come from the next best source.',
  noHeadings:
    'No headings were found (short text set clearly larger than the body), so the chapters are page ranges.',
  droppedLines: (count: number) =>
    `${pluralize(count, 'line')} removed as page numbers, running headers or footers.`,
  emptyPages: (count: number, pages: string) =>
    `${pluralize(count, 'page')} had no text and are left out (${pages}). They are probably scanned images: run the PDF through the OCR tool on this site first to keep their words.`,
  chapterList: 'Chapters',
  moreChapters: (count: number) => `…and ${pluralize(count, 'more chapter')}.`,
  whatCarries:
    'Text, paragraphs and headings carry over; every e-reader lays them out in its own way. Images are left out, tables become plain paragraphs, pages set in columns are read straight across, and footnotes become ordinary paragraphs where they stood.',
  openingPages: 'Opening pages',
  chapterNumber: (n: number) => `Chapter ${n}`,
  pageRange: (first: number, last: number) =>
    first === last ? `Page ${first}` : `Pages ${first}–${last}`,
  contents: 'Contents',
  untitled: 'Untitled',
  noText: 'This PDF has no text to put in an EPUB.',
  noTextHelp:
    'Its pages are probably scanned images. Run it through the OCR tool on this site to add a text layer, then convert the result.',
  badLanguage: 'The language must be a code such as en, fr or pt-BR.',
  emptyTitle: 'Give the book a title.',
  tooManyPages: (max: number) => `This tool takes PDFs of up to ${max} pages.`,
  noPages: 'This PDF has no pages.',
});
