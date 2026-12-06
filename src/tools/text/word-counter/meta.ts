import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'word-counter',
  category: 'text',
  title: 'Word & Character Counter',
  description:
    'Count words, characters, sentences and paragraphs, with reading and speaking time and a table of the words you use most often.',
  intro:
    'Paste or type any text to see its length measured every useful way: words, characters with and without spaces, sentences, paragraphs and lines. Estimates for reading and speaking time help when you are writing to a limit, whether that is an essay, a meta description or a five-minute talk.\n\nA frequency table shows which words you lean on most, with common filler words left out.',
  keywords: [
    'word count',
    'character count',
    'letter count',
    'count words',
    'reading time',
    'speaking time',
    'sentence count',
    'paragraph count',
    'word frequency',
    'essay length',
    'how many words',
    'number of words',
  ],
  related: [
    'text/case-converter',
    'text/text-diff',
    'code/regex-tester',
    'text/lorem-ipsum-generator',
  ],
  howItWorks: [
    'Words are found with the browser’s language-aware segmenter, so text in languages without spaces between words, such as Chinese or Japanese, is counted sensibly.',
    'Characters are counted as people see them: an emoji or an accented letter is one character, however it is stored.',
    'Reading time assumes 230 words per minute and speaking time 140, typical for adult readers and presenters.',
  ],
  faq: [
    {
      q: 'Does a hyphenated word count as one word or two?',
      a: 'One. "Well-known" and "state-of-the-art" are each counted as a single word, which matches how most word processors and style guides count.',
    },
    {
      q: 'Why does my count differ slightly from my word processor?',
      a: 'Tools disagree on edge cases such as numbers, URLs and symbols standing alone. Differences of a fraction of a percent are normal; none of them is more correct than the others.',
    },
    {
      q: 'Is my text stored anywhere?',
      a: 'No. Counting happens as you type, in this tab, and the text disappears when you close the page.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Count words',
    intent: 'inspect',
    relevance: 70,
    text: ['prose'],
  },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
