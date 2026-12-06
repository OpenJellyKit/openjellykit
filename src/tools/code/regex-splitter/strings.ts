import { formatNumber } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/regex-splitter', {
  pattern: 'Split on',
  patternPlaceholder: 'e.g. \\s*[,;]\\s*',
  trim: 'Trim each piece',
  dropEmpty: 'Drop empty pieces',
  keepDelimiters: 'Keep delimiters',
  keepDelimitersHelp: 'Lists each matched delimiter as an item of its own, between the pieces.',
  format: 'Output',
  lines: 'Lines',
  json: 'JSON array',
  ignoreCase: 'Ignore case (i)',
  multiline: 'Multiline (m)',
  dotAll: 'Dot matches newline (s)',
  unicode: 'Unicode (u)',
  inputLabel: 'Text',
  inputPlaceholder: 'Text to split',
  outputLabel: 'Pieces',
  sample:
    'Ingredients: flour, sugar ;butter,, eggs;  vanilla extract ,baking powder; ; a pinch of salt',
  tooSlow: 'This pattern took too long and was stopped.',
  tooSlowDetail: 'Nested or overlapping quantifiers can make matching take exponential time.',
  pieces: (count: number) =>
    plural(count, { one: '1 piece.', other: `${formatNumber(count, 0)} pieces.` }),
  piecesDropped: (count: number, dropped: number) =>
    plural(count, {
      one: `1 piece; ${formatNumber(dropped, 0)} empty dropped.`,
      other: `${formatNumber(count, 0)} pieces; ${formatNumber(dropped, 0)} empty dropped.`,
    }),
  noSplit: 'The pattern did not match, so the text is one piece.',
});
