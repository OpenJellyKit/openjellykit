import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'duplicate-word-finder',
  category: 'text',
  title: 'Duplicate Word Finder',
  description:
    'Catch accidental doubled words such as “the the” with their line numbers, and see which words you lean on too often in your text.',
  intro:
    'A doubled word is one of the hardest typos to see, because the eye skips the second copy, and spell checkers often let it through. Paste your text or open a file and every place a word is written twice in a row is listed with its line number and the words around it, then marked in a copy of your text.\n\nBelow that, a list of your most used words shows where you repeat yourself across the whole piece, with common words such as “the” and “and” left out unless you ask for them.',
  keywords: [
    'doubled words',
    'repeated words',
    'the the',
    'proofreading',
    'overused words',
    'word repetition',
    'typo checker',
    'word frequency',
  ],
  related: [
    'text/repeated-phrase-finder',
    'text/text-analyzer',
    'text/word-counter',
    'text/sentence-counter',
  ],
  howItWorks: [
    'The text is split into words, keeping hyphenated words and contractions whole, and each word is compared with the one before it without regard to case.',
    'A pair is flagged only when nothing but spaces or a line break separates the two copies, so a deliberate repeat with punctuation (“no, no”) is left alone.',
    'Three or more copies in a row are reported once, with the number of copies.',
    'The most used words are counted across the whole text; words that appear only once are not listed.',
  ],
  faq: [
    {
      q: 'Why is “had had” flagged when it is correct?',
      a: 'The tool finds every word written twice in a row; it cannot tell a deliberate double from a slip. A few are correct English, such as “had had” or “that that”. Read each finding in context and keep the ones you meant.',
    },
    {
      q: 'Does it work in languages other than English?',
      a: 'Yes for doubled words: any language whose words the browser can separate works. The list of common words that are left out of the most used words is English.',
    },
    {
      q: 'How long a text can I check?',
      a: 'Up to 2 MB. The table lists the first 500 doubled words, and the marked-up copy of your text is shown for texts up to 50,000 characters.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown'],
    maxFiles: 1,
    action: 'Find doubled words',
    intent: 'inspect',
    relevance: 15,
    text: ['prose'],
  },
  limits: { maxTextBytes: 2 * 1024 * 1024, maxInputBytes: 2 * 1024 * 1024 },
});
