import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json-schema-generator',
  category: 'data',
  title: 'JSON Schema Generator',
  description:
    'Infer a JSON Schema (draft 2020-12) from sample JSON, with types, required keys, array items and formats.',
  intro:
    'Writing a schema by hand for an API response or a config file is slow and easy to get wrong. Paste a real example and get a draft 2020-12 schema back: every property with its type, nested objects and arrays described all the way down, and the keys that appeared every time marked as required.\n\nThe more examples you give it, the better the guess. Items of an array are merged, so a key missing from one item becomes optional and a value that is sometimes null gets both types. Treat the result as a solid first draft to tighten by hand.',
  keywords: [
    'json schema',
    'infer schema',
    'schema from json',
    'draft 2020-12',
    'api contract',
    'validation schema',
    'openapi',
    'type inference',
    'required fields',
    'json structure',
  ],
  related: [
    'data/json-validator',
    'code/json-formatter',
    'data/mock-data-generator',
    'data/yaml-json-converter',
    'data/json-viewer',
  ],
  howItWorks: [
    'Each value becomes a type: object, array, string, integer, number, boolean or null. A field that holds both whole and decimal numbers becomes number.',
    'All items of an array are merged into one items schema. A property is required only when it appears in every object merged at that place; its value may still be null.',
    'When a field holds different kinds of value, the schema lists them together, such as ["string", "null"]. Keywords like properties or format apply only to their own type, so the combined schema stays correct.',
    'A string field gets a format (date-time, date, time, uuid, ipv4, email or uri) only when every value seen there matches it.',
  ],
  faq: [
    {
      q: 'Which version of JSON Schema does it produce?',
      a: 'Draft 2020-12, the current one, declared with $schema at the top. The keywords used (type, properties, required, items, format, additionalProperties) mean the same in drafts 6 and 7, so only the $schema line would need changing for an older validator.',
    },
    {
      q: 'Why is a field I always send not required?',
      a: 'Only the sample is visible to this tool. If one of the objects you pasted lacks the key, it cannot be required. Add it to the sample, or edit the required list afterwards.',
    },
    {
      q: 'Does it work out enums, minimums or patterns?',
      a: 'No. A sample cannot show which values are allowed, only which were present, so the schema describes structure and types. Add enum, minimum, maxLength and similar rules yourself where they matter.',
    },
    {
      q: 'How large a sample can I use?',
      a: 'Up to 5 MB of JSON nested at most 256 levels deep. Large arrays are fine: fifty thousand records are merged in well under a second.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Generate a JSON Schema',
    intent: 'create',
    relevance: 40,
    text: ['json'],
  },
  produces: { kinds: ['application/json'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
