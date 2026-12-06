import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sentence-case',
  category: 'text',
  title: 'Sentence Case Converter',
  description:
    'Rewrite shouting or oddly capitalised text in normal sentence form, with a capital only where a sentence begins.',
  intro:
    'Text written entirely in capitals, or with a capital on every word, is hard to read. Paste it here and it is lowercased, then the first letter of each sentence and of each new line is capitalised again, along with the word I on its own.\n\nA sentence is taken to start after a full stop, question mark, exclamation mark or ellipsis followed by a space. Names, places and acronyms are not recognised, so read the result through and put their capitals back.',
  keywords: [
    'fix all caps',
    'normal case',
    'capitalize first letter',
    'sentence capitalization',
    'convert caps to normal',
    'proper case',
    'readable text',
  ],
  faq: [
    {
      q: 'Why are names lowercase in the result?',
      a: 'The tool cannot tell a name from an ordinary word, so every letter is lowercased before sentence starts are capitalised. Proper nouns and acronyms need their capitals restored by hand.',
    },
    {
      q: 'Where does it decide a new sentence starts?',
      a: 'After a full stop, question mark, exclamation mark or ellipsis that is followed by a space, and at the start of every line. An abbreviation such as "e.g." followed by a space therefore also starts a new sentence.',
    },
    {
      q: 'Does it work in languages other than English?',
      a: 'The lowercasing and capitalising follow Unicode rules for any script with letter case. Only the standalone pronoun I is an English-specific rule.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to sentence case',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'sentence' } },
});
