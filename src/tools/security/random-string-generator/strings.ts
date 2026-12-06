import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/random-string-generator', {
  characters: 'Characters',
  alphanumeric: 'Letters and digits (A-Z, a-z, 0-9)',
  letters: 'Letters (A-Z, a-z)',
  lowercase: 'Lowercase letters and digits (a-z, 0-9)',
  uppercase: 'Uppercase letters and digits (A-Z, 0-9)',
  digits: 'Digits (0-9)',
  hex: 'Hexadecimal, lowercase (0-9, a-f)',
  hexUpper: 'Hexadecimal, uppercase (0-9, A-F)',
  base58: 'Base58 (no 0, O, I or l)',
  urlSafe: 'URL-safe (A-Z, a-z, 0-9, - and _)',
  custom: 'Custom set',
  customSet: 'Your characters',
  customHelp:
    'Each character you type is one symbol. Duplicates count once; spaces and line breaks are ignored.',
  customPlaceholder: 'ABCDEF123456!?',
  length: 'Length',
  unit: 'characters',
  noun: 'string',
  nounPlural: 'strings',
  chooseLength: (min: number, max: number) => `Choose a length from ${min} to ${max} characters.`,
  needTwo: 'Type at least two different characters for the custom set.',
  tooManySymbols: (max: number) => `A custom set can have at most ${max} different characters.`,
  summary: (size: number, bits: string) =>
    `${size} possible characters in each position: about ${bits} bits of entropy.`,
});
