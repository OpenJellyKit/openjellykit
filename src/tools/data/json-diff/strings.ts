import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json-diff', {
  arrays: 'Compare arrays',
  matchItems: 'Match moved items',
  byPosition: 'By position',
  arraysHelp:
    'Match moved items lines up equal items first, so an insertion does not mark every later item as changed.',
  original: 'Original',
  changed: 'Changed',
  originalJson: 'Original JSON',
  changedJson: 'Changed JSON',
  pasteOriginal: 'Paste the original JSON',
  pasteChanged: 'Paste the changed JSON',
  loadSample: 'Load sample documents',
  swap: 'Swap original and changed',
  clear: 'Clear both documents',
  openFiles: 'Open two JSON files',
  openFilesHint: 'The first fills Original, the second Changed. Or drop one file at a time.',
  differences: 'Differences',
  comparing: 'Comparing…',
  comparingDocuments: 'Comparing the documents',
  nothingYet: 'Nothing to compare yet',
  pasteBoth:
    'Paste or open a JSON document on each side to list what was added, removed and changed.',
  originalInvalid: 'The original is not valid JSON.',
  changedInvalid: 'The changed document is not valid JSON.',
  equivalent: 'The documents hold the same data. Key order and number formatting do not count.',
  differencesFound: (count: number) => `${pluralize(count, 'difference')} found.`,
  added: 'Added',
  removed: 'Removed',
  changedLabel: 'Changed',
  change: 'Change',
  path: 'Path',
  before: 'Before',
  after: 'After',
  showingFirst: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total} differences.`,
  fellBack:
    'Some arrays were too long to match item by item, so they were compared by position instead.',
  duplicateKeys: (which: string, key: string, line: number, column: number) =>
    `The ${which} repeats the key "${key}" in one object (first at line ${line}, column ${column}); only its last value was compared.`,
  theOriginal: 'original',
  theChanged: 'changed document',
  sampleOriginal:
    '{\n  "name": "storefront",\n  "version": "2.3.0",\n  "port": 8080,\n  "features": ["search", "cart", "reviews"],\n  "database": { "host": "db.internal", "pool": 10, "ssl": false },\n  "owners": [{ "name": "Ana", "role": "lead" }, { "name": "Kenji", "role": "dev" }]\n}',
  sampleChanged:
    '{\n  "version": "2.4.0",\n  "name": "storefront",\n  "port": 8080.0,\n  "features": ["search", "wishlist", "cart", "reviews"],\n  "database": { "host": "db.internal", "pool": 20, "ssl": true, "timeoutMs": 5000 },\n  "owners": [{ "name": "Ana", "role": "lead" }, { "name": "Kenji", "role": "maintainer" }]\n}',
});
