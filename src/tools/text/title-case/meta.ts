import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'title-case',
  category: 'text',
  title: 'Title Case Converter',
  description:
    'Capitalise headlines and titles the way editors do, keeping short words such as of, and and the in lowercase.',
  intro:
    'Paste a headline, a book or article title, or a list of section headings, one per line. Each line comes back with its main words capitalised and its short joining words left small: "a guide to the art of war" becomes "A Guide to the Art of War".\n\nThe first and last word of a line are always capitalised, and so is the word after a colon or a dash, so subtitles read correctly. Everything other than the letters stays where it was.',
  keywords: [
    'headline capitalization',
    'capitalize title',
    'headline case',
    'book title capitalization',
    'ap style',
    'chicago style',
    'capitalize words',
    'heading case',
  ],
  faq: [
    {
      q: 'Which words are kept lowercase?',
      a: 'A fixed list of short words: a, an, the, and, but, or, nor, for, so, yet, as, at, by, in, of, on, per, to, via and vs. Longer prepositions such as with, from and into are capitalised, which matches AP style.',
    },
    {
      q: 'Does it follow AP or Chicago style?',
      a: 'It follows the rules the two share, with a single word list. Chicago also lowercases longer prepositions such as with and between, so for Chicago you may want to lowercase those few words by hand.',
    },
    {
      q: 'What happens to words already in capitals, like NASA?',
      a: 'Each word is rebuilt from its first letter in capitals and the rest in lowercase, so NASA becomes Nasa. Restore acronyms by hand after converting.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to title case',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'title' } },
});
