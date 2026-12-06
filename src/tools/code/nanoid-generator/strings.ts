import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/nanoid-generator', {
  noun: 'ID',
  nounPlural: 'IDs',
  length: 'Length',
  alphabet: 'Alphabet',
  urlSafe: 'URL-safe (A–Z a–z 0–9 _ -)',
  alphanumeric: 'Letters and digits',
  lowercase: 'Lowercase and digits',
  hex: 'Hex (0–9 a–f)',
  digits: 'Digits only',
  unambiguous: 'No look-alikes (no 0 O o 1 I l)',
  custom: 'Custom',
  customAlphabet: 'Custom alphabet',
  customPlaceholder: 'e.g. ABCDEFGHJKMNPQRSTVWXYZ23456789',
  customHelp: 'Every character you type is used once, with equal chance.',
  alphabetTooShort: 'The alphabet needs at least two different characters.',
  alphabetTooLong: (max: number) => `The alphabet can have at most ${max} characters.`,
  duplicateCharacter: (character: string) =>
    `“${character}” appears more than once in the alphabet.`,
  duplicateDetail: 'A repeated character would come up more often than the others.',
  lengthOutOfRange: (min: number, max: number) =>
    `Choose a length from ${min} to ${max} characters.`,
  entropy: 'Randomness per ID',
  bits: (bits: string) => `${bits} bits`,
  combinations: (count: string, size: number) => `${count} possible IDs from ${size} characters`,
  forOnePercent: 'IDs for a 1% chance of any repeat',
  forOnePercentHint: 'Generate fewer than this and a repeat stays very unlikely.',
  atMillion: 'Chance of a repeat among 1 million IDs',
  atBillion: 'Chance of a repeat among 1 billion IDs',
  collisionTitle: 'Collision odds',
  about: (value: string) => `about ${value}`,
  scientific: (mantissa: string, exponent: number) => `${mantissa} × 10^${exponent}`,
  percent: (value: string) => `${value}%`,
  certain: 'practically certain',
});
