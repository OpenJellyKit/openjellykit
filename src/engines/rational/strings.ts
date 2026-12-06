import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/rational', {
  empty: 'Enter a number or a fraction.',
  notANumber: (text: string) => `“${text}” is not a number or a fraction.`,
  forms: 'Write a whole number (7), a decimal (0.75), a fraction (3/4) or a mixed number (1 1/2).',
  zeroDenominator: 'A fraction cannot have zero as its denominator.',
  divideByZero: 'Division by zero is undefined.',
  notFinite: 'Enter a finite number.',
  tooLong: (max: number) => `Keep each number under ${max} characters.`,
  exponentTooLarge: 'That exponent is too large to work with exactly.',
});
