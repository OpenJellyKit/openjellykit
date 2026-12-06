import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-unflatten',
  category: 'data',
  title: 'JSON Unflattener',
  description:
    'Rebuild nested JSON from a flat object whose keys are paths like user.address.city or items[0].id, split on dots, slashes or underscores.',
  intro:
    'Exports from spreadsheets, key and value stores, environment files and translation tools often hold JSON as one flat object, each key spelling out a path. Paste that object here and the nested structure comes back: user.address.city becomes a city inside an address inside a user, and tags.0 and tags.1 become an array.\n\nIt reads separator paths with a dot, slash, underscore or double underscore, and bracket paths such as items[0]["unit price"]. Where two paths contradict each other, it names the one at fault instead of quietly dropping data.',
  keywords: [
    'expand json',
    'dot notation to json',
    'nest keys',
    'flat to nested',
    'key value to json',
    'paths to object',
    'restore structure',
  ],
  faq: [
    {
      q: 'What does the input need to look like?',
      a: 'A single JSON object whose keys are paths and whose values are the values to place there, for example {"user.name": "Ana", "user.tags.0": "admin"}. Values may be anything JSON allows, including objects and arrays.',
    },
    {
      q: 'What happens to missing array positions?',
      a: 'If paths give items 0 and 2 of an array but not 1, the missing item is filled with null so the others keep their positions, and a warning says how many were filled.',
    },
    {
      q: 'Can a huge index like items.999999999 freeze the page?',
      a: 'No. An index far larger than the number of paths in the input would make an array of empty slots, so it is refused with a message naming the key.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Unflatten',
    intent: 'convert',
    relevance: 10,
    text: ['json'],
  },
  produces: { kinds: ['application/json'] },
  preset: { of: 'data/json-flatten', values: { direction: 'unflatten' } },
});
