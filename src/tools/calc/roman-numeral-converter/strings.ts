import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/roman-numeral-converter', {
  input: 'Number or Roman numeral',
  inputHelp: 'Type 1 to 3999 to get a numeral, or a numeral such as MCMXCIV to get its value.',
  convert: 'Convert',
  result: 'Result',
  romanNumeral: 'Roman numeral',
  number: 'Number',
  parts: 'How it adds up',
  part: 'Part',
  value: 'Value',
  sum: (parts: string, total: string) => `${parts} = ${total}`,
  standardForm: 'Standard form',
  notStandard: (input: string, standard: string) =>
    `“${input}” is not written the standard way. Its value is read by the usual rule, and the standard form is ${standard}.`,
  enterSomething: 'Enter a number from 1 to 3999, or a Roman numeral.',
  zero: 'There is no Roman numeral for zero.',
  zeroDetail: 'The Romans had no symbol for zero; the numerals start at I (1).',
  tooLarge: 'Standard Roman numerals stop at 3999 (MMMCMXCIX).',
  tooLargeDetail:
    'Larger values used a bar over a letter to multiply it by 1,000, which has no agreed plain-text form.',
  wholeOnly: 'Only whole numbers from 1 to 3999 have Roman numerals.',
  notANumeral: (character: string) => `“${character}” is not a Roman numeral letter.`,
  numeralLetters: 'Roman numerals use only I, V, X, L, C, D and M.',
  numeralTooLarge: 'That numeral adds up to more than 3999, the largest standard value.',
  numeralTooLong: 'That numeral is too long to be a standard Roman numeral.',
});
