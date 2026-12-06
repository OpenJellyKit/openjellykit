import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-word-counter', {
  readingWpm: 'Reading speed',
  wordsPerMinuteUnit: 'words per minute',
  dropTitle: 'Drop a PDF here',
  dropHint: 'Counted on your device. Nothing is uploaded.',
  resultTitle: 'Counts',
  emptyHint: 'Add a PDF to count its words, characters and pages.',
  loadingEngine: 'Loading PDF engine',
  pageOf: (number: number, total: number) => `Reading page ${number} of ${total}`,
  summary: (words: number, pages: number) =>
    `${pluralize(words, 'word')} on ${pluralize(pages, 'page')}`,
  noTextSummary: (pages: number) => `No text found on ${pluralize(pages, 'page')}`,
  noTextNote:
    'This PDF has no text layer, so there is nothing to count. Scanned pages are pictures of text; convert them to images and use Image to Text to recognise the words first.',
  someEmptyNote: (pages: number) =>
    `${pluralize(pages, 'page')} had no text. Scanned or image-only pages are not counted.`,
  words: 'Words',
  characters: 'Characters',
  charactersNoSpaces: 'Characters without spaces',
  pages: 'Pages',
  wordsPerPage: 'Words per page',
  readingTime: 'Reading time',
  atPace: (wpm: number) => `At ${formatNumber(wpm, 0)} words per minute`,
  durationSeconds: (seconds: number) => `${seconds} s`,
  durationMinutes: (minutes: number, seconds: number) =>
    seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`,
  durationHours: (hours: number, minutes: number) =>
    minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`,
  perPage: 'Per page',
  page: 'Page',
  tableCut: (shown: number, total: number) =>
    `Showing the first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} pages. The totals above cover every page.`,
});
