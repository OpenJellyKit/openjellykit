import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/big-number-calculator', {
  a: 'First number (a)',
  b: 'Second number (b)',
  numberHelp:
    'Digits with an optional sign, decimal point and exponent (1.5e300). Spaces and underscores between digits are ignored.',
  operation: 'Operation',
  add: 'Add (a + b)',
  subtract: 'Subtract (a − b)',
  multiply: 'Multiply (a × b)',
  divide: 'Divide (a ÷ b)',
  divmod: 'Whole-number division with remainder',
  power: 'Power (a to the power b)',
  sqrt: 'Square root of a',
  precision: 'Significant digits',
  precisionHelp: 'For division, square roots and powers that do not come out exact.',
  input: 'Numbers',
  result: 'Result',

  empty: (name: string) => `${name} is empty.`,
  notANumber: (name: string) => `${name} is not a number this tool can read.`,
  notANumberDetail:
    'Use digits with an optional minus sign, one decimal point and an exponent such as e-20. Commas are not accepted, because they mean a decimal point in some countries.',
  tooManyDigits: (name: string, max: number) =>
    `${name} has more than ${formatNumber(max)} significant digits.`,
  exponentTooLarge: (name: string, max: number) =>
    `${name} is too large or too small: keep it between 10^-${formatNumber(max)} and 10^${formatNumber(max)}.`,
  limitDetail: 'Larger numbers would make the page stop responding.',
  divideByZero: 'Cannot divide by zero.',
  negativeRoot: 'Negative numbers have no real square root.',
  negativeRootDetail: 'The square root of −x is i times the square root of x, an imaginary number.',
  zeroToNegative: 'Zero to a negative power is undefined: it would mean dividing by zero.',
  negativeFractionalPower:
    'A negative number to a fractional power has no real value. Use a whole-number power, or a positive base.',
  resultTooLarge: (max: number) =>
    `The result would have more than ${formatNumber(max)} digits, which is more than this tool shows.`,
  resultTooLargeDetail: 'Try a smaller power, or fewer digits in the numbers.',

  exact: 'Exact',
  rounded: (digits: number) => `Rounded to ${pluralize(digits, 'significant digit')}`,
  summaryExact: (scientific: string) => `${scientific}, exact.`,
  summaryRounded: (scientific: string, digits: number) =>
    `≈ ${scientific}, rounded to ${pluralize(digits, 'significant digit')}.`,
  summaryDivmod: (quotient: string, remainder: string) =>
    `Quotient ${quotient}, remainder ${remainder}.`,
  scientific: 'Scientific notation',
  digits: 'Digits before the point',
  decimals: 'Digits after the point',
  significant: 'Significant digits',
  accuracy: 'Accuracy',
  resultValue: 'Result in full',
  eNotation: 'E notation (for pasting into code)',
  quotient: 'Quotient (rounded toward zero)',
  remainder: 'Remainder (same sign as a)',
  check: 'Check: a = quotient × b + remainder',
  checkHolds: 'Holds exactly.',
});
