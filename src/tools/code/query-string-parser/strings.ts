import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/query-string-parser', {
  view: 'Show as',
  table: 'Table',
  json: 'JSON',
  plusAsSpace: 'Read + as a space',
  plusAsSpaceHelp: 'Browsers and form posts write a space as +. Turn off for APIs that do not.',
  inputLabel: 'URL or query string',
  inputPlaceholder: 'https://example.com/search?q=shoes&size=42 or q=shoes&size=42',
  sample:
    'https://shop.example.com/search?q=trail+running+shoes&size=42&color=blue&color=black&price_max=120&sort=&in_stock&city=K%C3%B6ln&emoji=%F0%9F%91%9F#results',
  resultTitle: 'Parameters',
  emptyHint: 'Paste a URL or a query string to list its parameters.',
  found: (count: number) => `${pluralize(count, 'parameter')} found.`,
  noQuery: 'This URL has no query string.',
  noParameters: 'There are no parameters in this text.',
  parameters: 'Parameters',
  names: 'Distinct names',
  repeatedNames: 'Repeated names',
  numberColumn: '#',
  nameColumn: 'Name',
  valueColumn: 'Value',
  jsonTitle: 'As JSON',
  jsonHint: 'A name that appears more than once becomes a list.',
  repeated: (names: string) => `Repeated: ${names}.`,
  malformed: (count: number) =>
    `${pluralize(count, 'percent sequence')} could not be decoded and ${count === 1 ? 'is' : 'are'} shown as written.`,
  truncated: (shown: number, total: number) =>
    `The table shows the first ${shown} of ${total} parameters; the JSON view has them all.`,
});
