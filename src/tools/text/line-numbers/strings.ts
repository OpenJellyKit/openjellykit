import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/line-numbers', {
  mode: 'Mode',
  add: 'Add numbers',
  strip: 'Remove numbers',
  start: 'Start at',
  padding: 'Padding',
  padNone: 'None',
  padZeros: 'Zeros (01)',
  padSpaces: 'Spaces ( 1)',
  separator: 'After the number',
  sepDot: 'Full stop (1. )',
  sepColon: 'Colon (1: )',
  sepParen: 'Bracket (1) )',
  sepPipe: 'Bar (1 | )',
  sepTab: 'Tab',
  sepSpace: 'Space',
  skipBlank: 'Skip blank lines',
  inputLabel: 'Text',
  inputPlaceholder: 'Paste the lines to number, or numbered lines to clean',
  outputLabel: 'Result',
  sample:
    'Preheat the oven to 200 °C.\nSlice the leeks and rinse them well.\nSoften them in butter for ten minutes.\n\nStir in the cream and season.\nBake for 25 minutes until golden.\n',
  numbered: (count: number, first: number, last: number) =>
    count === 0
      ? 'There are no lines to number.'
      : `Numbered ${pluralize(count, 'line')}, ${first} to ${last}.`,
  stripped: (count: number) => `Removed the numbers from ${pluralize(count, 'line')}.`,
  notNumbered: (line: number) =>
    `Line ${line} does not start with a number, so nothing was removed. This mode only strips numbering that every line has.`,
  tooLarge: 'The numbers would be too large. Choose a smaller start.',
});
