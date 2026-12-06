import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'csv-random-sample',
  category: 'data',
  title: 'CSV Random Sample',
  description:
    'Draw a random sample of rows from a CSV, as a number or a percentage, optionally stratified by a column and repeatable with a seed.',
  intro:
    'Spot-check an export, pick records for an audit, or cut a huge table down to something you can test with. This tool draws rows at random without repeats, keeps the header, and by default leaves the chosen rows in their original order.\n\nStratify by a column, such as region, and each value keeps its share of the table in the sample. Leave the seed empty for a fresh draw from your browser’s secure random generator every time, or type a seed to draw the same sample again later from the same table.',
  keywords: [
    'random rows',
    'sample rows',
    'subset',
    'audit sample',
    'stratified sampling',
    'random selection',
    'test data',
    'shuffle rows',
  ],
  related: [
    'data/csv-splitter',
    'data/csv-sort-filter',
    'data/csv-analyzer',
    'calc/random-picker',
    'data/frequency-counter',
  ],
  howItWorks: [
    'Every row has the same chance of being chosen, and no row is chosen twice. Without a seed the draw uses crypto.getRandomValues with rejection sampling, so no row is favoured.',
    'A percentage is rounded to whole rows: 10% of 15 rows is 2. Asking for more rows than the table has returns all of them, and you are told.',
    'Stratifying splits the sample across the column’s values in proportion to how often each occurs, rounding by largest remainder so the total is exactly what you asked for.',
    'With a seed, a fixed generator seeded from your text makes the draw repeatable. It is meant for reproducing a sample, not for anything that must be unpredictable.',
  ],
  faq: [
    {
      q: 'Why does the sample change when I edit an option?',
      a: 'Without a seed, every change draws again. Type any text as a seed to hold the sample still: the same seed, table and settings always give the same rows.',
    },
    {
      q: 'Can a small group be left out of a stratified sample?',
      a: 'Yes, when its share rounds down to zero, as a group of 2 rows does in a 5% sample of 100. Draw a larger sample if every group must appear.',
    },
    {
      q: 'How large a table can it sample from?',
      a: 'Up to 5 MB of text. The table stays in this browser tab and is never uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Take a sample',
    intent: 'extract',
    relevance: 20,
    boostWhen: ['manyRows'],
    text: ['csv'],
  },
  produces: { kinds: ['text/csv', 'text/tab-separated-values'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
