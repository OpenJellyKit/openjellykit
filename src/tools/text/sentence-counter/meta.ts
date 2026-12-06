import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sentence-counter',
  category: 'text',
  title: 'Sentence Counter',
  description:
    'Split text into sentences and see how many there are, the average words per sentence and a readability grade.',
  intro:
    'Paste your writing to count its sentences and measure how long they run. Each sentence is listed with its word count and first words, and the longest and shortest are pointed out, so the one that needs splitting is easy to find.\n\nTwo readability figures sit next to the count: the Flesch–Kincaid grade, an estimate of the US school year a reader needs, and the Flesch reading ease score, where higher means easier.',
  keywords: [
    'count sentences',
    'number of sentences',
    'sentence length',
    'words per sentence',
    'long sentences',
    'flesch kincaid',
    'readability grade',
  ],
  faq: [
    {
      q: 'How does it decide where a sentence ends?',
      a: 'At a full stop, question mark or exclamation mark followed by a space, and at a line that ends without one, such as a heading. A line break followed by a lower-case letter is read as the same sentence wrapped onto the next line.',
    },
    {
      q: 'Why is "Dr. Smith" counted as two sentences?',
      a: 'An abbreviation with a full stop, followed by a capital letter, looks exactly like the end of a sentence. Expect the count to be slightly high in text full of abbreviations.',
    },
    {
      q: 'What is a good average sentence length?',
      a: 'Around 15 to 20 words reads comfortably for most audiences. Mixing short and long sentences matters as much as the average.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown'],
    maxFiles: 1,
    action: 'Count sentences',
    intent: 'inspect',
    relevance: 10,
  },
  preset: { of: 'text/text-analyzer', values: { report: 'sentences' } },
});
