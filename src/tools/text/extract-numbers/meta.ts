import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-numbers',
  category: 'text',
  title: 'Extract Numbers',
  description:
    'Pull every integer, decimal and negative number out of text, with an exact sum, average, smallest and largest.',
  intro:
    'Paste a report, an e-mail or a block copied from a web page and get every number in it, one per line, ready to paste into a spreadsheet. Underneath you see how many there are, their sum and average, and the smallest and largest.\n\nTell the tool how your text writes numbers (1,234.5 or 1.234,5) and thousands separators are read as part of the number rather than splitting it. The arithmetic is exact, so 0.1 and 0.2 add up to 0.3, not 0.30000000000000004.',
  keywords: [
    'number extractor',
    'pull digits',
    'sum numbers in text',
    'find figures',
    'numbers from text',
    'decimal extractor',
  ],
  related: [
    'text/extract-phone-numbers',
    'text/extract-emails',
    'text/extract-urls',
    'text/word-counter',
    'text/text-analyzer',
  ],
  howItWorks: [
    'Numbers are found with their sign, thousands separators, decimal part and an optional exponent (1.5e3). Each is listed in plain form: no grouping, a point for decimals.',
    'A minus sign counts only where it cannot be a hyphen, so COVID-19 gives 19 and 2020-2021 gives two years. A number glued to the end of a word (Q3, mp3) is skipped; one followed by a unit (12kg, 100%) is kept.',
    'The sum and average are worked out in exact decimal arithmetic. The average is rounded to ten decimal places.',
    'Removing duplicates compares values, so 1.50 and 1.5 count as the same number; the first spelling is kept.',
  ],
  faq: [
    {
      q: 'Why is 1,5 read as two numbers?',
      a: 'In the 1,234.5 style a comma only joins groups of exactly three digits. If your text uses a comma for decimals, choose the 1.234,5 style instead.',
    },
    {
      q: 'Does it read percentages, prices and units?',
      a: 'It reads the number and drops the symbol: 12.5% gives 12.5, €40 gives 40 and 3kg gives 3. Spaces used as thousands separators (1 234) are not joined, so they give two numbers.',
    },
    {
      q: 'Are numbers written in words or in other digit systems found?',
      a: 'No. Only the digits 0 to 9 are read. "Twelve" and Arabic-Indic or Devanagari digits are left out.',
    },
    {
      q: 'How much text can it take?',
      a: 'Up to 1 MB of text at a time, which can hold hundreds of thousands of numbers. Nothing leaves your browser.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'List the numbers',
    intent: 'extract',
    relevance: 10,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
  preset: { of: 'text/extract-emails', values: { find: 'numbers' } },
});
