import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'constant-case',
  category: 'text',
  title: 'Constant Case Converter',
  description:
    'Write constant and environment variable names in CONSTANT_CASE: capital letters with underscores between words.',
  intro:
    'Constants, enum members and environment variables are usually written as capital words joined by underscores. Paste "max retry count", maxRetryCount or max-retry-count and get MAX_RETRY_COUNT.\n\nEach line becomes one name, so a list of settings turns into a block of variable names ready for an .env file or a constants module. Spaces, punctuation and existing case changes all mark where one word ends and the next begins.',
  keywords: [
    'screaming snake case',
    'upper snake case',
    'env variable name',
    'environment variable',
    'macro case',
    'enum name',
    'all caps underscore',
    'dotenv',
  ],
  faq: [
    {
      q: 'Is this the same as SCREAMING_SNAKE_CASE?',
      a: 'Yes. The names describe the same style: every letter in capitals and an underscore between words. It is also called upper snake case or macro case.',
    },
    {
      q: 'Will the names be valid environment variables?',
      a: 'For plain English input, yes. Accented and non-Latin letters are kept, and a line that starts with a digit gives a name that starts with one, and many shells reject both. Check such lines before using them.',
    },
    {
      q: 'How are the words found in camelCase input?',
      a: 'A new word starts at each step from a small letter or digit to a capital, and an acronym stays together, so "apiBaseURL" becomes API_BASE_URL.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to CONSTANT_CASE',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'constant' } },
});
