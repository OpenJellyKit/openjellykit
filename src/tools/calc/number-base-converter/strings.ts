import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/number-base-converter', {
  number: 'Number',
  numberHelp: 'A whole number, optionally negative. Spaces and underscores are ignored.',
  from: 'Written in',
  binary: 'Binary (base 2)',
  octal: 'Octal (base 8)',
  decimal: 'Decimal (base 10)',
  hexadecimal: 'Hexadecimal (base 16)',
  otherBase: 'Another base',
  fromBase: 'Its base',
  alsoShow: 'Also show base',
  alsoShowHelp: 'Any base from 2 to 36. Digits above 9 use the letters a to z.',
  uppercase: 'Upper-case letters',
  convert: 'Convert',
  inEveryBase: 'In every base',
  baseN: (base: number) => `Base ${base}`,
  bitLength: 'Bit length',
  digitCount: 'Decimal digits',
  enterANumber: 'Enter a number to convert.',
  badBase: 'The base must be a whole number from 2 to 36.',
  notADigit: (character: string, base: number) => `“${character}” is not a digit in base ${base}.`,
  digitsAllowed: (base: number, last: string) =>
    base <= 10
      ? `Base ${base} uses the digits 0 to ${last}.`
      : `Base ${base} uses the digits 0 to 9 and the letters a to ${last}, in either case.`,
  tooLong: (limit: string) => `Numbers of up to ${limit} digits can be converted.`,
});
