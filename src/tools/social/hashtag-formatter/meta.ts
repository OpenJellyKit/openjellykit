import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'hashtag-formatter',
  category: 'social',
  title: 'Hashtag Formatter',
  description:
    'Turn a list of words and phrases into unique CamelCase hashtags, with a count limit and sorting, ready to paste under a post.',
  intro:
    'Paste the topics for a post, one per line or separated by commas, and get a clean block of hashtags back. Phrases are joined into a single tag with each word capitalised, so "summer holiday" becomes #SummerHoliday, which is easier to read and lets screen readers say the words.\n\nRepeats are removed even when their letter case differs, punctuation and emoji are dropped, and entries with no letters are skipped because most platforms do not turn them into links. Set a limit to stay under the cap of the platform you post to; caps change, so check its current rules.',
  keywords: [
    'hashtag generator',
    'camelcase hashtags',
    'instagram hashtags',
    'tag list',
    'remove duplicate hashtags',
    'pascalcase',
    'caption tags',
    'accessible hashtags',
  ],
  related: [
    'social/caption-formatter',
    'social/social-character-counter',
    'social/fancy-text-generator',
    'text/case-converter',
    'social/thread-splitter',
  ],
  howItWorks: [
    'Your list is split into entries at line breaks, commas, semicolons and hash signs, so pasted hashtags are taken apart too.',
    'Each entry is split into words at spaces and punctuation. Apostrophes are dropped without splitting, so "don’t" stays one word.',
    'Words are joined into one tag. CamelCase capitalises the first letter of each word and leaves the other letters as you typed them.',
    'Repeats are found ignoring letter case and the first spelling is kept. The limit keeps the first entries in your list, and sorting happens after it.',
  ],
  faq: [
    {
      q: 'Why capitalise each word in a hashtag?',
      a: 'Platforms treat #summerholiday and #SummerHoliday as the same tag, but the capitals make it readable at a glance and let screen readers pronounce the separate words instead of guessing.',
    },
    {
      q: 'Which characters are kept?',
      a: 'Letters in any script, digits, accents and underscores. Spaces, punctuation and emoji are removed because they end a hashtag on most platforms.',
    },
    {
      q: 'Why was an entry like 2025 skipped?',
      a: 'A tag made only of digits is not turned into a link on Instagram, X or TikTok, so it would be wasted. Add a word to it, such as "new year 2025".',
    },
    {
      q: 'Is there a limit on how much I can paste?',
      a: 'The text box takes up to 1 MB, which is tens of thousands of entries. The count limit is separate and only affects how many hashtags are kept in the result.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Make hashtags',
    intent: 'convert',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
