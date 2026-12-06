import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('data/weighted-average-calculator', {
  pairs: 'Values and weights',
  pairsPlaceholder: 'One item per line: an optional name, then the value, then its weight',
  pairsHelp:
    'Example: Calculus 88 4. Separate with spaces, tabs, commas or semicolons. A first line with no digits, such as a header, is skipped.',
  sample: 'Calculus 88 4\nChemistry 92 3\nEnglish 79 3\nHistory 85 2\nStudio art 95 1',
  decimals: 'Round result to',
  auto: 'Full precision',
  places: (count: number) => pluralize(count, 'decimal place'),
  formTitle: 'Your items',
  resultTitle: 'Weighted average',
  weightedMean: 'Weighted average',
  totalWeight: 'Total weight',
  items: 'Items',
  plainMean: 'Unweighted mean',
  plainMeanHint: 'Every item counted equally, for comparison',
  working: 'Working',
  weightedSum: 'Sum of value × weight',
  division: 'Weighted average',
  breakdown: 'Items',
  item: 'Item',
  value: 'Value',
  weight: 'Weight',
  share: 'Share of weight',
  percent: (value: string) => `${value}%`,
  unnamed: (line: number) => `Line ${line}`,
  moreRows: (shown: number, total: number) =>
    `Showing the first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} items. The result uses all of them.`,
  enterPairs: 'Enter at least one value and its weight.',
  enterPairsDetail: 'Put each item on its own line, for example: Calculus 88 4',
  needsTwo: (line: number) => `Line ${line} needs a value followed by a weight.`,
  needsTwoDetail:
    'End the line with two numbers: the value, then its weight. Use a point for decimals (2.5) and no thousands separators.',
  tooManyNumbers: (line: number) =>
    `Line ${line} has more than two numbers, so its value and weight are unclear.`,
  tooManyNumbersDetail:
    'Give the line a name that starts with a letter, or remove the extra numbers.',
  negativeWeight: (line: number) => `The weight on line ${line} is negative.`,
  negativeWeightDetail: 'Weights must be zero or more.',
  zeroWeight: 'The weights add up to zero.',
  zeroWeightDetail: 'At least one item needs a weight above zero.',
  tooMany: (max: number) => `This tool takes up to ${formatNumber(max, 0)} items at once.`,
  tooLarge: 'The numbers are too large to work with.',
  tooLargeDetail: 'A total is beyond the largest number a browser can represent (about 1.8e308).',
  truncated: (max: number) =>
    `The list reached the ${formatNumber(max, 0)}-character limit, so anything after that was cut off.`,
});
