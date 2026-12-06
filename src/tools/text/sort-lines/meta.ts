import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sort-lines',
  category: 'text',
  title: 'Sort Lines',
  description:
    'Put lines in alphabetical, natural, length or reverse order, using your language rules for accents and case.',
  intro:
    'Sort a list of names, words or file names alphabetically from A to Z or Z to A. Natural order reads numbers as numbers, so Chapter 2 comes before Chapter 10, and you can also order lines from shortest to longest.\n\nSorting follows the conventions of your browser language, so accented letters sit beside their plain forms rather than after Z. Turn on "Ignore case" to keep lines that differ only in capitals in their original order.',
  keywords: [
    'alphabetize',
    'alphabetical order',
    'order list',
    'sort a to z',
    'natural sort',
    'sort by length',
    'arrange lines',
  ],
  faq: [
    {
      q: 'Why is "item 10" before "item 2"?',
      a: 'That is plain alphabetical order, which compares character by character. Choose "Natural (2 before 10)" to compare runs of digits as numbers.',
    },
    {
      q: 'Are blank lines sorted too?',
      a: 'Yes, unless you turn on "Remove empty lines", in which case they are dropped before sorting. Blank lines sort to the top in A to Z order.',
    },
    {
      q: 'Is the sort stable?',
      a: 'Yes. Lines that compare as equal keep the order they had, which matters when case is ignored or when sorting by length.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Sort alphabetically',
    intent: 'edit',
    relevance: 35,
  },
  produces: { kinds: ['text/plain'] },
  preset: {
    of: 'text/text-cleaner',
    values: {
      order: 'az',
      stripInvisible: false,
      trimLines: false,
      collapseSpaces: false,
      removeEmpty: false,
    },
  },
});
