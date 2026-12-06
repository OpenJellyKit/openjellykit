import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/query-string-builder', {
  base: 'Base URL',
  basePlaceholder: 'https://example.com/search (optional)',
  baseHelp: 'Parameters already in it are kept; a #fragment stays at the end.',
  arrays: 'Repeated names',
  repeat: 'Repeat: a=1&a=2',
  brackets: 'Brackets: a[]=1&a[]=2',
  indexed: 'Indexed: a[0]=1&a[1]=2',
  comma: 'Comma: a=1,2',
  spaces: 'Spaces as',
  percent: '%20',
  plus: '+',
  inputLabel: 'Parameters',
  inputPlaceholder: 'One per line, as name=value. Repeat a name to send a list.',
  resultLabel: 'Query string',
  sample:
    'q=trail running shoes\nsize=42\ncolor=blue\ncolor=black\nprice_max=120\ncity=Köln & Bonn\nin_stock=',
  built: (parameters: number, names: number) =>
    `${pluralize(parameters, 'parameter')} under ${pluralize(names, 'name')}.`,
  noName: (line: number) => `Line ${line} has no name before its = sign.`,
  badBase: 'The base URL could not be read.',
  badBaseDetail: 'Write it in full, starting with https:// or http://, or leave it empty.',
  loneSurrogate: (line: number) =>
    `Line ${line} contains half of an emoji or other paired character, which cannot be encoded.`,
});
