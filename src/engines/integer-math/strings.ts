import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/integer-math', {
  empty: 'Enter a whole number.',
  notAnInteger: (text: string) => `“${text}” is not a whole number.`,
  notAnIntegerDetail:
    'Use digits only, with an optional minus sign. Spaces and underscores between digits are ignored.',
  decimalDetail: 'This calculator works with whole numbers. Remove the decimal part.',
  tooManyDigits: (max: number) => `Numbers are limited to ${max} digits here.`,
  tooManyDigitsDetail: 'Larger numbers would make the page stop responding.',
});
