import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-duplicate-lines',
  category: 'text',
  title: 'Remove Duplicate Lines',
  description:
    'Keep the first occurrence of every line and drop the repeats, with options to ignore case and spacing.',
  intro:
    'Merged mailing lists, log extracts and keyword exports often repeat the same entry many times. This keeps each line the first time it appears, removes every later copy, and reports how many it took out. The order of what remains is unchanged.\n\nComparisons are exact by default. Switch on "Ignore case" to treat Apple and apple as one, or "Ignore spacing when comparing" to match lines that differ only in spaces.',
  keywords: ['dedupe', 'deduplicate', 'unique lines', 'distinct', 'remove repeats', 'uniq'],
  faq: [
    {
      q: 'Which copy is kept?',
      a: 'The first one, exactly as it was written. Later copies are removed even when they differ only in case or spacing and those options are on.',
    },
    {
      q: 'Do I have to sort the list first?',
      a: 'No. Repeats are found anywhere in the text, not only next to each other, and the original order is kept. Choose a line order if you also want the result sorted.',
    },
    {
      q: 'Are accented letters typed in different ways the same?',
      a: 'Yes. An é typed as one character and one typed as e plus an accent mark look the same and are treated as the same line.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Dedupe lines',
    intent: 'edit',
    relevance: 40,
  },
  produces: { kinds: ['text/plain'] },
  preset: {
    of: 'text/text-cleaner',
    values: {
      dedupe: true,
      stripInvisible: false,
      trimLines: false,
      collapseSpaces: false,
      removeEmpty: false,
    },
  },
});
