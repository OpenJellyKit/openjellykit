import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-flatten',
  category: 'data',
  title: 'JSON Flattener',
  description:
    'Flatten nested JSON into a single object of dot or bracket paths, such as order.items.0.sku, and turn it back again.',
  intro:
    'Spreadsheets, environment variables, translation files, search indexes and many logging tools want flat key and value pairs, not nested objects. Paste nested JSON and every value comes out under the full path that leads to it, such as order.customer.name or order.items[1].qty.\n\nChoose plain separator paths (a dot, a slash, an underscore or a double underscore) or bracket paths, which mark array indexes and quote keys containing dots so that every path reads back exactly. The same tool unflattens: switch the direction or press swap to rebuild the nested document from its paths.',
  keywords: [
    'dot notation',
    'flat keys',
    'key paths',
    'nested to flat',
    'json to key value',
    'object paths',
    'denormalize',
    'collapse json',
  ],
  related: [
    'data/json-unflatten',
    'data/json-to-csv',
    'data/json-sort-keys',
    'code/json-formatter',
    'data/csv-json-converter',
  ],
  howItWorks: [
    'The document is read by a strict JSON parser that keeps numbers exactly as written and treats every key, even __proto__, as ordinary data.',
    'Every value that is not a non-empty object or array becomes one entry, keyed by the path to it. Empty objects and arrays are kept as values so nothing disappears.',
    'Unflattening splits each path into its parts and rebuilds the objects and arrays. A whole number in a path makes an array unless you turn that off; missing array items become null.',
  ],
  faq: [
    {
      q: 'What if a key already contains a dot?',
      a: 'With separator paths, {"a.b": 1} and {"a": {"b": 1}} both flatten to "a.b", so the result cannot be unflattened faithfully. The tool warns when this happens. Bracket paths quote such keys, as in ["a.b"], and always read back exactly.',
    },
    {
      q: 'Why did unflattening make an array where I wanted an object?',
      a: 'A path part that is a whole number, such as the 0 in tags.0, is read as an array index. Turn off “Number segments make arrays” to keep it as an object key, or use bracket paths, where only [0] means an index.',
    },
    {
      q: 'What happens to two paths that clash?',
      a: 'If one path gives a place a value and another needs that place to be an object, as with "a": 1 and "a.b": 2, there is no single correct result, so the tool stops and names the path instead of guessing.',
    },
    {
      q: 'How large a document can it handle?',
      a: 'Up to 5 MB of JSON, nested up to 1,000 levels. It all runs in this browser tab, so the data never leaves your device.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Flatten',
    intent: 'convert',
    relevance: 25,
    text: ['json'],
  },
  produces: { kinds: ['application/json'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
