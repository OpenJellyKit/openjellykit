import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json-sort-keys', {
  order: 'Order',
  alpha: 'A to Z',
  natural: 'Natural',
  strict: 'Code point',
  orderHelp:
    'A to Z ignores case. Natural also puts item2 before item10. Code point follows character codes, so Z comes before a.',
  descending: 'Reverse order',
  indent: 'Indent',
  n2Spaces: '2 spaces',
  n4Spaces: '4 spaces',
  tabs: 'Tabs',
  minify: 'One line',
  inputLabel: 'JSON',
  inputPlaceholder: 'Paste JSON here, or drop a .json file',
  outputLabel: 'Sorted JSON',
  sorted: (objects: number, keys: number) =>
    `Sorted ${pluralize(keys, 'key')} in ${pluralize(objects, 'object')}. Arrays keep their order.`,
  nothingToSort: 'There are no objects in this JSON, so there is nothing to sort.',
  duplicates: (count: number, key: string, line: number, column: number) =>
    `${pluralize(count, 'repeated key')} found, the first "${key}" at line ${line}, column ${column}. Only the last value of each was kept.`,
  sample:
    '{\n  "version": 3,\n  "name": "storefront",\n  "scripts": { "test": "vitest", "build": "next build", "dev": "next dev" },\n  "dependencies": { "zod": "4.1.0", "react": "19.2.0", "next": "16.0.0" },\n  "regions": [\n    { "zone": "eu-west-2", "id": "r10", "primary": true },\n    { "zone": "us-east-1", "id": "r2", "primary": false }\n  ],\n  "Author": "Ops team"\n}',
});
