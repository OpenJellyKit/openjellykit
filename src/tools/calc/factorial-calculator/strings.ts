import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/factorial-calculator', {
  n: 'n',
  nHelp: 'A whole number from 0 to 10,000.',
  inputTitle: 'Factorial',
  resultTitle: 'n!',
  enterN: 'Enter a whole number.',
  notWhole: 'Factorials are defined here for whole numbers only.',
  notWholeDetail: 'Non-integer values need the gamma function, which this tool does not compute.',
  negative: 'There is no factorial of a negative number.',
  tooLarge: (max: string) => `This tool computes factorials up to ${max}!.`,
  tooLargeDetail: 'Larger results run to hundreds of thousands of digits and would slow the page.',
  digits: 'Digits',
  trailingZeros: 'Trailing zeros',
  scientific: 'Scientific notation',
  exactValue: 'Exact value',
  definition: 'Definition',
  summary: (n: string, digits: string) => `${n}! has ${digits} digits.`,
  summaryOne: (n: string) => `${n}! has 1 digit.`,
  zeroNote: '0! is 1: the empty product, and the number of ways to arrange nothing.',
});
