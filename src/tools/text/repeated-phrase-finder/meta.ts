import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'repeated-phrase-finder',
  category: 'text',
  title: 'Repeated Phrase Finder',
  description:
    'Find the phrases of two to six words that a text uses more than once, with how often each one appears.',
  intro:
    'Writers fall into stock phrases without noticing: the same opening, the same transition, the same three-word claim in every paragraph. Paste a draft, a speech or a set of product descriptions and this tool lists every phrase that appears more than once, most frequent first, so you can decide which repeats are deliberate and which to vary.\n\nSet the shortest and longest phrase to look for and how many times a phrase must appear. A phrase that only ever occurs inside a longer one is folded into it, so the list stays short.',
  keywords: [
    'repeated phrases',
    'n-gram',
    'ngram counter',
    'phrase frequency',
    'repetitive writing',
    'word sequences',
    'overused phrases',
    'duplicate phrases',
  ],
  related: [
    'text/duplicate-word-finder',
    'text/text-analyzer',
    'text/word-counter',
    'text/text-diff',
  ],
  howItWorks: [
    'The text is split into words and every run of words between sentence punctuation is cut into overlapping phrases of each length you asked for.',
    'Phrases are counted without regard to case. Commas do not break a phrase; full stops, question and exclamation marks, colons, semicolons and blank lines do.',
    'When a shorter phrase appears exactly as often as a longer phrase that begins or ends with it, only the longer one is listed.',
    'Phrases made only of very common words, such as “of the”, are hidden by default because almost every text repeats them.',
  ],
  faq: [
    {
      q: 'Why is a phrase I repeated missing from the list?',
      a: 'Either it is shorter than the shortest length set, it crosses a full stop or other sentence break, it consists only of common words, or every appearance is part of a longer listed phrase. Lower the shortest length or turn on common phrases to see more.',
    },
    {
      q: 'Is repetition always bad?',
      a: 'No. Repeating a key term keeps writing clear, and repetition is a tool in speeches. The list shows what repeats; whether to change it is your call.',
    },
    {
      q: 'How large a text can it handle?',
      a: 'Up to 1 MB, roughly 170,000 words. The table lists the 300 most frequent phrases and says how many more there are.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown'],
    maxFiles: 1,
    action: 'Find repeated phrases',
    intent: 'inspect',
    relevance: 10,
    text: ['prose'],
  },
  limits: { maxTextBytes: 1024 * 1024, maxInputBytes: 1024 * 1024 },
});
