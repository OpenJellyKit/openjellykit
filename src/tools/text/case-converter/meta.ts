import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'case-converter',
  category: 'text',
  title: 'Case Converter',
  description:
    'Change text to UPPERCASE, lowercase, Title Case, sentence case, camelCase, snake_case, dot.case and more, line by line for whole lists at once.',
  intro:
    'Switch text between writing styles and programming conventions without retyping. Fix a headline that was typed with caps lock on, turn a phrase into a variable name, or convert a column of labels to snake_case in one paste.\n\nProgramming styles work line by line, so a list of names becomes a list of identifiers: camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, dot.case for config keys and path/case for routes. Accented letters and non-Latin scripts are handled correctly.',
  keywords: [
    'uppercase',
    'lowercase',
    'title case',
    'sentence case',
    'camelcase',
    'pascalcase',
    'snake case',
    'kebab case',
    'constant case',
    'dot case',
    'path case',
    'capitalize',
    'caps lock',
    'slug',
  ],
  related: ['text/word-counter', 'text/text-diff', 'code/regex-tester', 'text/slug-generator'],
  howItWorks: [
    'For writing styles, the text is recased in place: spacing, punctuation and line breaks are untouched.',
    'For programming styles, each line is split into words at spaces, punctuation and existing capital-letter boundaries, then rejoined in the chosen convention.',
    'Title Case keeps short joining words such as "of", "and" and "the" lowercase unless they start or end the line.',
  ],
  faq: [
    {
      q: 'How does it split camelCase or acronyms into words?',
      a: 'A new word starts at each lowercase-to-uppercase step, and a run of capitals is treated as one word, so "parseHTTPResponse" becomes parse, HTTP, Response.',
    },
    {
      q: 'Which words stay lowercase in Title Case?',
      a: 'Articles, short conjunctions and short prepositions: a, an, the, and, but, or, nor, for, so, yet, as, at, by, in, of, on, per, to, via and vs. The first and last word are always capitalised.',
    },
    {
      q: 'Does it work with languages other than English?',
      a: 'Yes for upper and lower casing, which follow Unicode rules for any script that has letter case. Title Case small-word rules are English only.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown'],
    maxFiles: 1,
    action: 'Change case',
    intent: 'edit',
    relevance: 30,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
