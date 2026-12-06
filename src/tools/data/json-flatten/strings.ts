import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json-flatten', {
  direction: 'Direction',
  flatten: 'Flatten',
  unflatten: 'Unflatten',
  notation: 'Paths',
  dotNotation: 'Separator only',
  bracketNotation: 'Brackets for arrays',
  notationHelp:
    'Separator only writes items.0.sku. Brackets writes items[0].sku and quotes keys that contain dots, so every path reads back exactly.',
  separator: 'Separator',
  arrays: 'Number segments make arrays',
  arraysHelp: 'When on, a path like tags.0 rebuilds an array; when off, "0" stays an object key.',
  inputLabel: 'JSON',
  inputPlaceholder: 'Paste nested JSON to flatten, or a flat object of paths to unflatten',
  outputLabel: 'Result',
  flattened: (count: number) => `Flattened into ${pluralize(count, 'path')}.`,
  unflattened: (count: number) => `Rebuilt from ${pluralize(count, 'path')}.`,
  ambiguous: (count: number) =>
    count === 1
      ? `1 key contains the separator or is a whole number, so unflattening may not rebuild the same structure. Brackets for arrays avoids this.`
      : `${pluralize(count, 'key')} contain the separator or are whole numbers, so unflattening may not rebuild the same structure. Brackets for arrays avoids this.`,
  collisions: (count: number) =>
    `${pluralize(count, 'path')} came out the same as an earlier one; only the last value was kept.`,
  holes: (count: number) =>
    count === 1
      ? '1 array item had no path of its own and was filled with null.'
      : `${pluralize(count, 'array item')} had no path of their own and were filled with null.`,
  notContainer: 'Only an object or an array can be flattened.',
  notContainerDetail: 'This JSON is a single value, so it has no paths.',
  notFlat: 'To unflatten, provide a JSON object whose keys are paths.',
  notFlatDetail: (type: string) => `This JSON is ${type}.`,
  typeArray: 'an array',
  typeValue: 'a single value',
  badPath: (key: string) => `The key "${key}" is not a valid bracket path.`,
  badPathDetail:
    'Write names with dots, indexes as [0], and keys with special characters as ["key"].',
  conflict: (key: string) => `The path "${key}" clashes with another path.`,
  conflictDetail:
    'One path puts a value where another needs an object or an array, or two paths set the same place.',
  hugeIndex: (key: string) => `The index in "${key}" is far larger than the number of paths.`,
  hugeIndexDetail: 'It would create an array made almost entirely of empty slots.',
  tooDeep: (key: string) => `The path "${key}" is nested too deeply.`,
  sample:
    '{\n  "order": {\n    "id": "A-1042",\n    "customer": { "name": "Søren Ødegaard", "email": "soren@example.com" },\n    "items": [\n      { "sku": "KB-104", "qty": 1, "price": 89.5 },\n      { "sku": "CBL-USBC", "qty": 2, "price": 12 }\n    ],\n    "tags": ["gift", "priority"],\n    "notes": null\n  }\n}',
});
