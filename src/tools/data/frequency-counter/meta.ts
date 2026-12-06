import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'frequency-counter',
  category: 'data',
  title: 'Frequency Counter',
  description:
    'Count how often each value or word appears in a list and get a sorted frequency table with counts, shares and running totals.',
  intro:
    'Paste a list, one value per line, and see at once which values come up most: the most common answer in a survey export, the busiest city in an order list, the words a text leans on. Each different value gets its count, its share of the total and a running cumulative share.\n\nCount whole lines, comma-separated values, words in any language, or one column of a CSV file. Case can be ignored, so Lisbon and lisbon count together, and the whole table can be copied as CSV.',
  keywords: [
    'count occurrences',
    'value counts',
    'tally',
    'word frequency',
    'histogram',
    'distribution',
    'most common',
    'countif',
    'pareto',
  ],
  related: [
    'text/word-counter',
    'text/letter-frequency',
    'data/csv-analyzer',
    'text/remove-duplicate-lines',
    'data/statistics-calculator',
    'data/csv-random-sample',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The text is split into values: by line, by comma and line, into words, or by reading a CSV column with quoted fields understood. Spaces around values are trimmed and empty values skipped unless you turn that off.',
    'Words are runs of letters, digits and accents in any script; an apostrophe, hyphen or underscore between them keeps a word together, so e-mail and don’t count as one word.',
    'Values are counted exactly as written, or with case ignored. Ties are ordered naturally, so item 9 comes before item 10. Shares are of all values counted.',
    'The counting runs in a background thread, so a long list never freezes the page.',
  ],
  faq: [
    {
      q: 'Are numbers grouped into ranges?',
      a: 'No. Each different value is counted on its own, so 1.0 and 1 are two values. For averages, spread and percentiles use the statistics calculator.',
    },
    {
      q: 'How many values are shown?',
      a: 'All are counted. The table shows the 500 most frequent, and the CSV block under it holds up to 5,000 different values.',
    },
    {
      q: 'How long can the list be?',
      a: 'Up to 5 MB of text, pasted or opened from a file. It stays in this browser tab and is never uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/csv'],
    maxFiles: 1,
    action: 'Count values',
    intent: 'inspect',
    relevance: 15,
  },
  limits: { maxTextBytes: 5 * 1024 * 1024, maxInputBytes: 5 * 1024 * 1024 },
});
