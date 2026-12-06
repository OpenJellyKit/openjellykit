import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/pin-generator', {
  length: 'Length',
  digits: 'digits',
  avoidWeak: 'Skip easy-to-guess PINs',
  avoidWeakHelp: 'Redraws runs like 1234 or 9876, repeats like 1111, 1212 or 5550.',
  noRepeats: 'Use each digit once',
  noRepeatsHelp: 'No digit appears twice. Only possible up to 10 digits.',
  noun: 'PIN',
  nounPlural: 'PINs',
  chooseLength: (min: number, max: number) => `Choose a length from ${min} to ${max} digits.`,
  uniqueTooLong:
    'There are only 10 digits, so a PIN that uses each digit once can be at most 10 long.',
  space: (count: string, bits: string) =>
    `Drawn evenly from ${count} possible codes (about ${bits} bits of entropy).`,
  spaceFiltered: (bits: string) =>
    `Drawn evenly from the codes that pass your checks: a little under ${bits} bits of entropy.`,
});
