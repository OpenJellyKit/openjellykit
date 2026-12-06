import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/random-number-generator', {
  noun: 'number',
  nounPlural: 'numbers',
  min: 'From',
  max: 'To',
  rangeHelp: 'Both ends can come up.',
  kind: 'Kind',
  integers: 'Whole numbers',
  decimals: 'Decimals',
  places: 'Decimal places',
  count: 'How many',
  unique: 'No repeats',
  uniqueHelp: 'Each number comes up at most once, like drawing from a hat.',
  sort: 'Order',
  asDrawn: 'As drawn',
  ascending: 'Smallest first',
  descending: 'Largest first',
  separator: 'Separate with',
  newLine: 'New lines',
  comma: 'Commas',
  space: 'Spaces',
  enterRange: 'Enter both ends of the range.',
  reversed: 'The first number must not be larger than the second.',
  tooBig:
    'Numbers that large cannot be drawn exactly. Keep both ends within ±9,007,199,254,740,991.',
  tooWide: 'That range is too wide to draw from exactly at this many decimal places.',
  tooWideDetail: 'Use fewer decimal places or a narrower range.',
  emptyGrid: (places: number) => `No number with ${places} decimal places lies in that range.`,
  badCount: (max: number) => `Choose how many from 1 to ${max.toLocaleString('en-US')}.`,
  notEnough: (available: string) =>
    `Only ${available} different numbers lie in that range, so that many cannot be drawn without repeats.`,
  notEnoughDetail: 'Turn off No repeats, draw fewer, or widen the range.',
  summary: (count: number, possible: string) =>
    `${count.toLocaleString('en-US')} drawn from ${possible} possible values, each equally likely.`,
});
