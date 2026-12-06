import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/exponent-root-calculator', {
  mode: 'Calculate',
  power: 'Power',
  sqrt: 'Square root',
  cbrt: 'Cube root',
  nth: 'nth root',
  x: 'Number (x)',
  exponent: 'Exponent (n)',
  exponentHelp: 'A whole number, decimal or fraction such as 1/3. Negative exponents work too.',
  index: 'Root (n)',
  indexHelp: 'A whole number from 1 to 1,000.',
  inputTitle: 'Calculation',
  resultTitle: 'Result',
  enterX: 'Enter a number.',
  exponentError: (message: string) => `Exponent: ${message}`,
  badIndex: 'The root must be a whole number from 1 to 1,000.',
  zeroNegative: 'Zero cannot be raised to a negative power.',
  zeroNegativeDetail: 'That would mean dividing by zero.',
  value: 'Value',
  exactInteger: 'Exact',
  exactFraction: 'Exact fraction',
  fullValue: 'Full value',
  digitsHint: (count: string) => `${count} digits`,
  rounded: 'Rounded to 15 significant digits.',
  working: 'Working',
  exponentAsFraction: 'Exponent as a fraction',
  ruleNegative: 'A negative exponent means the reciprocal',
  ruleFraction: 'A fractional exponent a/b means the b-th root raised to the power a',
  ruleZero: 'Anything except zero raised to the power 0 is 1',
  check: 'Check',
  zeroToZero:
    '0⁰ is taken as 1, the convention used in algebra, combinatorics and most programming languages. Some texts leave it undefined.',
  noReal: 'No real value',
  noRealPower:
    'A negative number raised to a fraction with an even denominator has no real value. The principal complex value is shown.',
  noRealRoot: (n: number) =>
    n === 2
      ? 'A negative number has no real square root, because a square is never negative. The principal complex root is shown.'
      : `A negative number has no real root of even index ${n}, because an even power is never negative. The principal complex root is shown.`,
  equation: (expression: string, value: string) => `${expression} = ${value}`,
  otherRoot: (value: string) => `${value} is also a root, since an even power hides the sign.`,
  conjugateRoot: (value: string) => `${value} is also a root; the one shown is the principal root.`,
  principal: 'Principal value',
});
