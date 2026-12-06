import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-analyzer',
  category: 'text',
  title: 'Text Analyzer',
  description:
    'A full report on any text: words, unique words, sentences, paragraphs, readability grades, top words and reading time.',
  intro:
    'Paste a draft, or open a text or Markdown file, and get one report on how it reads: how many words and how many of them are different, how long the sentences and paragraphs run, six readability scores including Flesch reading ease and the Flesch–Kincaid grade, the words you use most and how long it takes to read or say aloud.\n\nThe Report menu narrows the page to one measure when that is all you need: characters and bytes, lines, paragraphs, sentences or reading time.',
  keywords: [
    'readability score',
    'flesch kincaid',
    'flesch reading ease',
    'gunning fog',
    'smog index',
    'coleman liau',
    'word frequency',
    'unique words',
    'text statistics',
    'writing analysis',
    'grade level',
  ],
  related: [
    'text/word-counter',
    'text/sentence-counter',
    'text/duplicate-word-finder',
    'text/repeated-phrase-finder',
    'text/reading-time-calculator',
    'text/character-counter',
  ],
  howItWorks: [
    'Words, sentences and characters are found with the browser’s language-aware text segmenter, so accented letters, emoji and scripts without spaces are handled sensibly.',
    'Syllables are estimated with English spelling rules (vowel groups, a silent final e, -es and -ed endings), then fed into the published formulas for each readability score.',
    'A line break followed by a lower-case letter is read as a wrapped sentence, not the end of one, so text pasted from an email or a PDF is not over-counted.',
    'Reading and speaking time divide the word count by the speeds you set, 230 and 140 words a minute by default.',
  ],
  faq: [
    {
      q: 'Which readability score should I use?',
      a: 'Flesch reading ease is the most widely quoted: 60 to 70 is plain English, and higher is easier. The grade scores estimate the US school year a reader needs. They disagree with one another by a grade or two, so look at the trend as you edit rather than one number.',
    },
    {
      q: 'Do the readability scores work for other languages?',
      a: 'No. The formulas and the syllable rules were built for English. Counts of words, characters, sentences and paragraphs work in any language, but the scores for other languages are not meaningful.',
    },
    {
      q: 'How large a text can it analyse?',
      a: 'Up to 2 MB, about 350,000 words or a long novel. The report updates as you type; on very long texts it can take a second.',
    },
    {
      q: 'Is my text uploaded?',
      a: 'No. The analysis runs in this browser tab and nothing is sent anywhere or kept after you close the page.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Analyze text',
    intent: 'inspect',
    relevance: 55,
    bestFor: ['text/plain', 'text/markdown'],
    text: ['prose'],
  },
  limits: { maxTextBytes: 2 * 1024 * 1024, maxInputBytes: 2 * 1024 * 1024 },
});
