import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'keyword-density-checker',
  category: 'social',
  title: 'Keyword Density Checker',
  description:
    'See which words and phrases a text repeats most, and what share of all its words each keyword takes up.',
  intro:
    'Paste an article, a product description or the HTML of a page, and this tool lists the words, two-word phrases or three-word phrases it uses most, each with its count and its density: the count divided by all the words in the text.\n\nAdd the keywords you are writing for to see how often each one appears in full. Common English words such as “the” and “with” are left out of the ranking unless you ask for them, and HTML is read for its visible words only, so tags, scripts and styles do not skew the figures.',
  keywords: [
    'keyword frequency',
    'word frequency',
    'seo density',
    'keyword stuffing',
    'phrase frequency',
    'most used words',
    'on-page seo',
    'content analysis',
    'ngram counter',
  ],
  related: [
    'social/headline-analyzer',
    'social/serp-snippet-preview',
    'social/meta-tag-generator',
    'text/word-counter',
    'text/text-analyzer',
    'text/repeated-phrase-finder',
  ],
  howItWorks: [
    'The text is split into words with your browser’s language-aware word splitter, so accents, apostrophes and non-Latin scripts count correctly.',
    'Phrases are built from words next to each other, and never across punctuation or a blank line, so “panels. Battery” is not a phrase.',
    'Density is the number of times a word or phrase appears, divided by the total number of words, as a percentage. Phrases are listed only when they appear at least twice.',
    'With common words left out, single common words are skipped, and so are phrases that start or end with one; they still count towards the total.',
  ],
  faq: [
    {
      q: 'What is a good keyword density?',
      a: 'There is no target that search engines publish. Most writers aim for a keyword that reads naturally, which usually lands between about 0.5% and 2.5%. The tool flags a keyword above 3% because a text that dense often reads as repetitive.',
    },
    {
      q: 'How is the density of a phrase worked out?',
      a: 'The same way as for one word: how many times the whole phrase appears, divided by the number of words in the text. Some tools multiply by the number of words in the phrase; this one does not, so a figure here may be lower than theirs.',
    },
    {
      q: 'Which words count as common?',
      a: 'A short list of everyday English words such as articles, pronouns and prepositions. For text in another language, switch “Leave out common words” off to see every word.',
    },
    {
      q: 'How much text can I check?',
      a: 'Up to 2 MB of text or a file of that size, which is several hundred thousand words. The analysis runs in your browser and nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown', 'text/html'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Keyword density',
    intent: 'inspect',
    relevance: 20,
    text: ['prose'],
  },
  limits: { maxTextBytes: 2 * 1024 * 1024, maxInputBytes: 2 * 1024 * 1024 },
});
