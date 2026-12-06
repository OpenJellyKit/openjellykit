import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'percentile-calculator',
  category: 'data',
  title: 'Percentile Calculator',
  description:
    'Find any percentile, the quartiles and the IQR of a data set, or the percentile rank of a single value.',
  intro:
    'Paste a list of numbers and ask either question: what value sits at the 90th percentile, or where does a given value rank among the rest. Percentiles are shown by all three common methods side by side, so you can match whichever spreadsheet, textbook or statistics package you are checking against.\n\nThe quartiles and interquartile range are always shown alongside, and a value’s rank comes with the counts behind it: how many values fall below, equal and above.',
  keywords: [
    'percentile rank',
    'quartile',
    'iqr',
    'interquartile range',
    '90th percentile',
    'p95',
    'percentile.inc',
    'percentile.exc',
    'nearest rank',
  ],
  related: [
    'data/statistics-calculator',
    'data/standard-deviation-calculator',
    'data/average-calculator',
    'data/csv-analyzer',
  ],
  howItWorks: [
    'Inclusive interpolates between the two closest values and matches Excel’s PERCENTILE.INC, Google Sheets and NumPy’s default. Exclusive matches PERCENTILE.EXC and has no answer for percentiles too close to 0 or 100 for the amount of data.',
    'Nearest rank picks the value at position ⌈p × n / 100⌉ in sorted order, so the answer is always one of your values.',
    'A value’s percentile rank is the share of values below it plus half the share equal to it. The shares strictly below, and at or below, are shown as well.',
  ],
  faq: [
    {
      q: 'Why do the three methods give different answers?',
      a: 'With a finite list of numbers a percentile often falls between two values, and each method settles that differently. The differences shrink as the data grows; with thousands of values they rarely matter.',
    },
    {
      q: 'Why does the exclusive method sometimes give no answer?',
      a: 'It places percentiles as if your data were a sample from a larger population, so it cannot reach below the 1/(n + 1) or above the n/(n + 1) point. With 5 values that means nothing below about the 17th or above about the 83rd percentile.',
    },
    {
      q: 'How much data can it take?',
      a: 'Up to 100,000 numbers, separated by spaces, commas, semicolons or line breaks. Your numbers are not put in the page address.',
    },
  ],
});
