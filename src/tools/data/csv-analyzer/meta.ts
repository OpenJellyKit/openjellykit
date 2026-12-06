import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-analyzer',
  category: 'data',
  title: 'CSV Analyzer',
  description:
    'Profile every column of a CSV: its type, missing and unique values, range, mean, median, distribution and outliers.',
  intro:
    'Open a CSV or TSV file, or paste a table, and get a profile of each column before you rely on the data: whether it holds numbers, dates, true/false values or text, how many cells are blank, how many distinct values there are, and the smallest and largest value.\n\nNumber columns also get the mean, median, standard deviation, quartiles, a histogram of how the values are spread and a list of the values that sit far outside the rest, with the row each one is on. Text columns list their most common values. The file is read in your browser and is not uploaded.',
  keywords: [
    'data profiling',
    'column statistics',
    'summary statistics',
    'outlier detection',
    'histogram',
    'missing values',
    'describe data',
    'data quality',
    'tsv',
    'mean median',
    'explore dataset',
  ],
  related: [
    'data/csv-studio',
    'data/csv-missing-values',
    'data/csv-validator',
    'data/statistics-calculator',
    'data/csv-json-converter',
    'data/csv-chart-maker',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The table is parsed according to RFC 4180, so quoted fields with commas and line breaks are read correctly. The delimiter is detected from the first rows unless you choose one.',
    'Each cell is trimmed. A blank cell is missing, and so, unless you turn the option off, are NA, N/A, null, NaN and None in any case. A column is a number, true/false or date column only if every value that is present fits that type; otherwise it is text.',
    'Numbers are plain decimals or scientific notation such as 1.5e3. Dates are ISO 8601 (2025-03-31, optionally with a time and offset). Values such as 1,234 or 31/03/2025 are treated as text, because their meaning depends on the locale.',
    'Quartiles and the median are interpolated the way spreadsheet QUARTILE.INC and MEDIAN do. Outliers are values below Q1 − 1.5 × IQR or above Q3 + 1.5 × IQR (Tukey fences). The histogram uses equal-width bins from the minimum to the maximum.',
  ],
  faq: [
    {
      q: 'Why is my number column shown as text?',
      a: 'A column counts as numbers only when every value that is present is a plain number. One word, a currency sign or a thousands separator such as 1,234 makes it text. The most common values list usually shows the culprit.',
    },
    {
      q: 'How large a file can it profile?',
      a: 'Files up to 40 MB, and pasted text up to 5 MB. The work runs in the background, so the page stays responsive, and changing the bins or the missing-value option reuses the table already read. The overview lists up to 200 columns, with details for the first 25.',
    },
    {
      q: 'What counts as an outlier?',
      a: 'A value more than one and a half interquartile ranges below the first quartile or above the third. It is a common rule of thumb, not proof of an error: check the rows listed before removing anything.',
    },
    {
      q: 'Is the standard deviation for a sample or a population?',
      a: 'For a sample: the sum of squared deviations is divided by the count minus one, as STDEV.S does in a spreadsheet.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Profile columns',
    intent: 'inspect',
    relevance: 60,
    text: ['csv'],
  },
  limits: {
    maxInputBytes: 40 * 1024 * 1024,
    maxTextBytes: 5 * 1024 * 1024,
    warnBytes: 15 * 1024 * 1024,
  },
});
