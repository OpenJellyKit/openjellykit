import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/backup-codes-generator', {
  noun: 'backup code',
  nounPlural: 'backup codes',
  format: 'Characters',
  digits: 'Digits',
  letters: 'Letters and digits',
  hex: 'Hexadecimal',
  formatHelp: 'Letters and digits leave out 0, 1, i, l and o, which are easy to misread on paper.',
  length: 'Length',
  characters: 'characters',
  grouping: 'Grouping',
  groupNone: 'None',
  groupHalves: 'Two halves',
  groupFours: 'Blocks of 4',
  groupFives: 'Blocks of 5',
  separator: 'Separator',
  hyphen: 'Hyphen',
  space: 'Space',
  chooseLength: (min: number, max: number) => `Choose a length from ${min} to ${max} characters.`,
  strength: (bits: string) =>
    `Each code is drawn evenly at random: about ${bits} bits, so guessing one is hopeless if the site limits attempts.`,
});
