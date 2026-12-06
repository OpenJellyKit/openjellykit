import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'snake-case',
  category: 'text',
  title: 'Snake Case Converter',
  description:
    'Convert phrases and camelCase names into lowercase snake_case for Python, Ruby and database column names.',
  intro:
    'Python variables, Ruby methods and most database columns use snake_case: lowercase words joined by underscores. Paste "Created At" or createdAt and get created_at.\n\nIt works one line at a time, which makes it quick to turn a header row pasted as a column, or a list of form labels, into column names. Spaces, hyphens, dots and other punctuation all become a single underscore, and nothing is left at either end.',
  keywords: [
    'snake_case',
    'underscore case',
    'python naming',
    'database column name',
    'camel to snake',
    'lower snake case',
    'sql column',
    'underscores',
  ],
  faq: [
    {
      q: 'What happens to existing underscores and repeated spaces?',
      a: 'Any run of separators, whether spaces, underscores, hyphens or punctuation, becomes one underscore, and leading or trailing ones are dropped. "  first -- name " becomes first_name.',
    },
    {
      q: 'How does it split camelCase input?',
      a: 'At every change from a small letter or digit to a capital, and before the last capital of an acronym, so "userIDNumber" becomes user_id_number.',
    },
    {
      q: 'I need SCREAMING_SNAKE_CASE. Is that here?',
      a: 'Yes, as CONSTANT_CASE in the Convert to menu. It splits the same way and uses capitals instead.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to snake_case',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'snake' } },
});
