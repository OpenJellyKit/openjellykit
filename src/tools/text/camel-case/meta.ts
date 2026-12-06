import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'camel-case',
  category: 'text',
  title: 'Camel Case Converter',
  description:
    'Turn phrases, column headings or other identifiers into camelCase names for JavaScript, Java and JSON keys.',
  intro:
    'Paste a phrase such as "order total amount" or an identifier in another style such as order_total_amount, and get orderTotalAmount back: the first word in lowercase, every later word starting with a capital, nothing in between.\n\nEach line is converted separately, so a pasted column of headings becomes a column of property names. Words are found at spaces, punctuation, underscores, hyphens and existing capital-letter steps.',
  keywords: [
    'camelcase',
    'lower camel case',
    'variable name',
    'javascript naming',
    'json keys',
    'snake to camel',
    'property name',
    'identifier',
  ],
  faq: [
    {
      q: 'How are acronyms handled?',
      a: 'A run of capitals counts as one word, and the last capital before a lowercase letter starts the next word. So "parseHTTPResponse" is read as parse, HTTP, Response and becomes parseHttpResponse.',
    },
    {
      q: 'What happens to accents and apostrophes?',
      a: 'Accented and non-Latin letters are kept as they are, so check that your language accepts them in names. Apostrophes are removed, so "user’s id" becomes usersId.',
    },
    {
      q: 'Can I convert many names at once?',
      a: 'Yes. Put one name per line. Each line becomes one identifier, and empty lines stay empty.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to camelCase',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'camel' } },
});
