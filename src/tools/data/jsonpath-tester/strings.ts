import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('data/jsonpath-tester', {
  path: 'JSONPath',
  pathPlaceholder: 'e.g. $.store.book[*].title',
  copyAs: 'Copy result as',
  values: 'Values',
  paths: 'Paths',
  pointers: 'JSON Pointers',
  copyAsHelp:
    'Paths are normalized JSONPath (RFC 9535); JSON Pointers (RFC 6901) suit most libraries and patch tools.',
  inputLabel: 'JSON document',
  inputPlaceholder: 'Paste a JSON document',
  orChooseFile: 'Or open a .json file',
  sample:
    '{\n  "store": {\n    "name": "Corner Books",\n    "book": [\n      { "category": "reference", "author": "Nigel Rees", "title": "Sayings of the Century", "price": 8.95 },\n      { "category": "fiction", "author": "Evelyn Waugh", "title": "Sword of Honour", "price": 12.99 },\n      { "category": "fiction", "author": "Herman Melville", "title": "Moby Dick", "isbn": "0-553-21311-3", "price": 8.99 },\n      { "category": "fiction", "author": "J. R. R. Tolkien", "title": "The Lord of the Rings", "isbn": "0-395-19395-8", "price": 22.99 }\n    ],\n    "bicycle": { "color": "red", "price": 19.95 }\n  },\n  "opening": { "weekdays": "9:00–18:00", "saturday": "10:00–16:00" }\n}',
  resultTitle: 'Matches',
  emptyHint: 'Paste a JSON document, then write a JSONPath to see what it selects.',

  enterPath: 'Enter a JSONPath to run.',
  mustStartWithDollar: 'A JSONPath starts with $, the root of the document.',
  mustStartWithDollarDetail: (example: string) => `For example: ${example}`,
  unclosedBracket: (column: number) => `The [ at character ${column} is never closed.`,
  unexpectedClose: (char: string, column: number) =>
    `There is a ${char} at character ${column} with nothing to close.`,
  unclosedQuote: (column: number) => `The quote at character ${column} is never closed.`,
  emptyBrackets: (column: number) => `The brackets at character ${column} are empty.`,
  trailingDot: 'A JSONPath cannot end with . or .. : name what to select after it.',
  trailingDotDetail: 'Use .* for every child, or ..* for everything below.',
  filtersOff: 'Filter expressions such as [?(@.price < 10)] are not available here.',
  filtersOffDetail:
    'Filters run as code, and this tool never runs code from a path. To keep the items that have a key, select the key and step back up with ^, as in $..book[*].isbn^. To pick by position, use indexes and slices such as [0,2] or [1:3].',
  scriptOff: 'Script expressions such as [(@.length-1)] are not available here.',
  scriptOffDetail:
    'They run as code, and this tool never runs code from a path. For the last item use the slice [-1:]; for the last two, [-2:].',
  invalidJson: (line: number, column: number, found: string) =>
    found
      ? `The document is not valid JSON: “${found}” at line ${line}, column ${column} is not allowed there.`
      : `The document is not valid JSON: it ends too early, at line ${line}, column ${column}.`,
  emptyDocument: 'Paste a JSON document to search.',
  unreadablePath:
    'Part of this JSONPath could not be read. Brackets hold a quoted name, an index, a slice such as 1:3, a list such as 0,2, or *.',
  tooDeep:
    'The document is nested too deeply to search with this path. Try a path without .. that names each level.',
  tooLong: 'This query took too long and was stopped.',
  tooLongDetail: 'Recursive descent (..) over a very large document can take a long time.',

  noMatches: 'No matches. The path is valid, but nothing in the document is at it.',
  matchCount: (count: number) => `${pluralize(count, 'match', 'matches')}.`,
  matchesTable: 'Matches',
  firstMatches: (shown: number) => `First ${shown} matches`,
  number: '#',
  location: 'Path',
  value: 'Value',
  result: 'Result',
  resultTruncated: (shown: number, total: number) =>
    `The result below holds the first ${shown} of ${total} matches; it would be too large to show in full.`,
  unsafeIntegers: (count: number) =>
    `${pluralize(count, 'integer')} in the document ${count === 1 ? 'is' : 'are'} too large for a JavaScript number and ${count === 1 ? 'is' : 'are'} shown rounded.`,
  duplicateKeys: (count: number) =>
    `${pluralize(count, 'object')} ${count === 1 ? 'repeats a key' : 'repeat keys'}; only the last value of a repeated key can be matched.`,
  lengthNote:
    'This JSONPath engine treats .length on an array as its number of items, on a string as its length in UTF-16 units, and [0] on a string as its first character; these values are not members of the document, and other engines do not return them.',
});
