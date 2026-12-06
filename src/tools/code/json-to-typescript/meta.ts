import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-to-typescript',
  category: 'code',
  title: 'JSON to TypeScript',
  description:
    'Generate TypeScript interfaces or type aliases from a JSON sample, with array items merged and missing keys made optional.',
  intro:
    'Paste an API response or a config file and get TypeScript declarations for it: one interface for every distinct object, named after the key it sits under, so items in an "orders" array become an Order.\n\nWhen an array holds objects of slightly different shapes, they are merged into one type, and a key that only some of them have is marked optional. Values that are sometimes null become "T | null", and mixed arrays become unions. Choose interfaces or type aliases, a name for the root type, and read-only properties if you want them.',
  keywords: [
    'generate types',
    'interface',
    'type alias',
    'ts types from json',
    'api response types',
    'infer',
    'quicktype',
    'json schema',
    'typings',
  ],
  related: ['code/json-formatter', 'code/diff-checker', 'code/sql-formatter', 'code/jwt-decoder'],
  howItWorks: [
    'The JSON is parsed by the browser and every value is reduced to its kind: string, number, boolean, null, array or object.',
    'The items of each array are merged into one shape. Keys present in only some items become optional, and different kinds become a union such as "string | number".',
    'Each distinct object shape becomes a declaration named after its key, singular for array items. Shapes that are identical share one declaration.',
    'Names that would hide a built-in type such as Date get a suffix, and keys that are not plain identifiers are quoted.',
  ],
  faq: [
    {
      q: 'How does it decide that a field is optional?',
      a: 'Only from your sample. A key is optional when some objects in the same array have it and others do not. If every sample object has a key, the tool cannot know it might be missing, so include varied examples when you can.',
    },
    {
      q: 'Why is a date typed as string?',
      a: 'JSON has no date type: a date arrives as text, and it is still a string until your code converts it. The same goes for ids written as text.',
    },
    {
      q: 'What does unknown[] mean in the result?',
      a: 'The array was empty in your sample, so there was nothing to infer its items from. Replace unknown with the real item type, or paste a sample where the array has content.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Samples up to 2 MB, nested up to 256 levels. A few representative records give the same result as thousands, and the JSON never leaves your device.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Generate TypeScript types',
    intent: 'convert',
    relevance: 35,
    text: ['json'],
  },
  produces: { kinds: ['application/typescript'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
