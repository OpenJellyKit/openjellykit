import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/search-multiple-pdfs', {
  filesTitle: 'PDFs',
  dropTitle: 'Drop PDFs here',
  dropHint: 'Add as many as you like. Their text is read on your device, one after another.',
  clear: 'Clear',
  searchTitle: 'Search',
  query: 'Find',
  queryPlaceholder: 'A word, a phrase or a pattern',
  mode: 'Search for',
  modeText: 'Text',
  modeRegex: 'Regular expression',
  matchCase: 'Match case',
  wholeWord: 'Whole words only',
  resultTitle: 'Matches',
  download: 'Download CSV',
  csvName: 'pdf-search-results.csv',
  emptyTitle: 'Nothing to search yet',
  emptyNoFiles: 'Add PDFs, then type what to look for.',
  emptyNoQuery: 'Type a word, a phrase or a pattern to search every PDF at once.',
  searching: 'Searching',
  readingPage: (name: string, page: number, total: number) =>
    `${name}: page ${formatNumber(page, 0)} of ${formatNumber(total, 0)}`,
  fileReady: (pages: number) => pluralize(pages, 'page'),
  fileNoText: (pages: number) => `${pluralize(pages, 'page')}, no text layer`,
  fileWaiting: 'Waiting',
  fileReading: 'Reading',
  tooMuchText: (name: string) =>
    `${name} was left out: together the PDFs hold more text than this tool can search at once.`,
  tooMuchTextDetail: 'Search the files in smaller groups.',
  tookTooLong: 'The search took too long and was stopped.',
  tookTooLongDetail:
    'Nested or overlapping repeats in a pattern can take very long on large text. Simplify the pattern.',

  summary: (matches: number, files: number, searched: number) =>
    `${pluralize(matches, 'match', 'matches')} in ${formatNumber(files, 0)} of ${pluralize(searched, 'PDF')}`,
  summaryNone: (searched: number) => `No matches in ${pluralize(searched, 'PDF')}`,
  fileTitle: (name: string, matches: number) =>
    `${name}: ${pluralize(matches, 'match', 'matches')}`,
  pageLine: (page: number) => `Page ${formatNumber(page, 0)}: `,
  shownOnly: (shown: number, total: number, kept: number) =>
    `Showing the first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} matches. The CSV lists ${total > kept ? `the first ${formatNumber(kept, 0)}` : 'all of them'}.`,
  countCapped: (cap: number) =>
    `Counting stopped at ${formatNumber(cap, 0)} matches. Make the search more specific to see them all.`,
  noTextNote: (count: number) =>
    count === 1
      ? 'One PDF has no text layer (it is probably scanned), so it cannot be searched.'
      : `${formatNumber(count, 0)} PDFs have no text layer (they are probably scanned), so they cannot be searched.`,
  noMatchFiles: 'No matches in',
  file: 'File',
  page: 'Page',
  before: 'Before',
  match: 'Match',
  after: 'After',
});
