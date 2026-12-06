import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/password-generator', {
  length: 'Length',
  characters: 'characters',
  lowercaseLettersAZ: 'Lowercase letters (a-z)',
  uppercaseLettersAZ: 'Uppercase letters (A-Z)',
  digits09: 'Digits (0-9)',
  symbols: 'Symbols (!@#$…)',
  leaveOutLookAlikes: 'Leave out look-alikes',
  skipsIL1: 'Skips I, l, 1, O, 0 and o, which are easy to confuse.',
  unavailable: 'unavailable',
  bitsOfEntropy: 'bits of entropy',
  passwordStrength: 'Password strength',
  estimatedTimeToCrackOffline: 'Estimated time to crack offline:',
  calculating: 'calculating…',
  password: 'password',
  // The result bar: what was made, in the tool's own words.
  made: (count: number, length: number, bits: string) =>
    count === 1
      ? `${length}-character password, ${bits} bits of entropy`
      : `${count} passwords of ${length} characters, ${bits} bits of entropy each`,
  turnOnAtLeast: 'Turn on at least one type of character.',
  chooseALengthBetweenAnd: (MIN_LENGTH: number, MAX_LENGTH: number) =>
    `Choose a length between ${MIN_LENGTH} and ${MAX_LENGTH}.`,
  weak: 'Weak',
  fair: 'Fair',
  strong: 'Strong',
  veryStrong: 'Very strong',
});
