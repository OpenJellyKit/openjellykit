import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'mock-json-generator',
  category: 'data',
  title: 'Mock JSON Generator',
  description:
    'Make a JSON array of fake records from a list of fields, ready to paste into a test, a mock API or a demo.',
  intro:
    'Front-end work often stalls while the real API is not ready. Describe the objects you expect, one field per line such as id: id, name: fullName or plan: oneOf(free, pro), and get back a pretty-printed JSON array to serve from a mock endpoint or load in a story or a unit test.\n\nNumbers and booleans come out as real JSON numbers and booleans, a field marked with ? is sometimes null, and the same seed always rebuilds the same array, so a snapshot test stays green.',
  keywords: [
    'fake json',
    'dummy json',
    'json fixtures',
    'mock api response',
    'sample json array',
    'test json',
    'json placeholder',
    'random json objects',
  ],
  faq: [
    {
      q: 'Can I describe nested objects?',
      a: 'No. Each record is a flat object with one key per field you list. For nested data, generate the parts separately and combine them, or flatten the shape your code expects into dotted names.',
    },
    {
      q: 'How do I get the same JSON again later?',
      a: 'Keep the schema and the seed. The generator is deterministic, so the same pair always gives exactly the same array, which is what a snapshot or fixture test needs.',
    },
  ],
  accepts: {
    kinds: ['application/json'],
    maxFiles: 1,
    action: 'Use as a JSON schema',
    intent: 'create',
    relevance: 5,
  },
  produces: { kinds: ['application/json'] },
  preset: { of: 'data/mock-data-generator', values: { format: 'json', rows: 25 } },
});
