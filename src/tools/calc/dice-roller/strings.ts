import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/dice-roller', {
  noun: 'roll',
  nounPlural: 'rolls',
  mode: 'Roll',
  dice: 'Dice',
  coins: 'Coins',
  notation: 'Dice notation',
  notationHelp:
    '2d6 is two six-sided dice. Add or subtract dice and numbers: 1d20+5, 3d6-1d4. 4d6kh3 keeps the highest 3; kl keeps the lowest. d% is 1 to 100.',
  coinCount: 'Number of coins',
  enterNotation: 'Enter dice to roll, for example 2d6.',
  unreadable: (text: string) => `“${text}” is not dice notation.`,
  unreadableDetail:
    'Write dice as NdS, such as 3d6, joined by + or −, with optional whole numbers.',
  tooManyTerms: (max: number) => `Use at most ${max} dice groups and numbers in one roll.`,
  badCount: (max: string) => `Roll from 1 to ${max} dice at a time.`,
  badSides: (max: string) => `A die needs from 1 to ${max} sides.`,
  badKeep: (term: string) => `${term} keeps more dice than it rolls, or none.`,
  hugeNumber: (max: string) => `Numbers added to a roll must be no larger than ${max}.`,
  badCoins: (max: string) => `Flip from 1 to ${max} coins at a time.`,
  heads: 'Heads',
  tails: 'Tails',
  headsShort: 'H',
  tailsShort: 'T',
  coinSummary: (heads: number, tails: number, sequence: string) =>
    `${heads} heads, ${tails} tails: ${sequence}`,
  range: (min: string, max: string) => `Possible totals: ${min} to ${max}.`,
  rangeAverage: (min: string, max: string, average: string) =>
    `Possible totals: ${min} to ${max}, average ${average}.`,
  withDropped: (range: string) => `${range} Dice in parentheses were rolled but not kept.`,
});
