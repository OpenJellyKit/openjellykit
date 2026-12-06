import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('data/average-calculator', {
  numbers: 'Numbers',
  numbersPlaceholder: 'One number per line, or separated by commas, spaces or semicolons',
  numbersHelp:
    'Use a point for decimals (2.5). A comma always separates two numbers, so write 1200, not 1,200.',
  decimals: 'Round results to',
  auto: 'Full precision',
  places: (count: number) => pluralize(count, 'decimal place'),
  formTitle: 'Your list',
  resultTitle: 'Averages',
  count: 'Count',
  sum: 'Sum',
  mean: 'Mean (average)',
  median: 'Median',
  mode: 'Mode',
  noMode: 'None',
  noModeHint: 'No value appears more often than the others.',
  modeHint: (times: number) => `Appears ${pluralize(times, 'time')}`,
  modesMore: (shown: string, more: number) => `${shown} and ${formatNumber(more, 0)} more`,
  spread: 'Spread',
  minimum: 'Smallest',
  maximum: 'Largest',
  range: 'Range',
  working: 'Working',
  meanFormula: 'Mean',
  medianRule: 'Median',
  medianOdd: (position: number) => `The middle value of the sorted list (position ${position}).`,
  medianEven: (low: number, high: number) =>
    `Halfway between the two middle values of the sorted list (positions ${low} and ${high}).`,
  enterNumbers: 'Enter at least one number.',
  enterNumbersDetail: 'Paste or type a list, for example 4, 8, 15, 16, 23, 42.',
  notANumber: (token: string, position: number) => `Item ${position}, “${token}”, is not a number.`,
  notANumberDetail:
    'Write numbers with digits and a decimal point, such as 12, -3.5 or 2e6. Remove units, currency signs and thousands separators.',
  tooMany: (max: number) => `This tool takes up to ${formatNumber(max, 0)} numbers at once.`,
  tooLarge: 'The numbers are too large to add together.',
  tooLargeDetail:
    'Their total is beyond the largest number a browser can represent (about 1.8e308).',
  truncated: (max: number) =>
    `The list reached the ${formatNumber(max, 0)}-character limit, so anything after that was cut off.`,
});
