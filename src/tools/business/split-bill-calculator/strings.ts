import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/split-bill-calculator', {
  formTitle: 'Bill',
  resultTitle: 'Who pays what',

  splitLabel: 'Split',
  evenly: 'Evenly',
  byItem: 'By item',
  subtotalLabel: 'Bill before tax and tip',
  subtotalHelp: 'The food and drink total on the receipt.',
  peopleLabel: 'People',
  itemsLabel: 'What each person had',
  itemsHelp:
    'One person per line: a name, a colon, then their prices, separated by + or spaces. A line named Shared is split evenly between everyone else.',
  itemsPlaceholder: 'Sam: 14.50 + 4\nAlex: 18\nShared: 9.50',
  itemsSample: 'Sam: 16.50 + 4.25\nAlex: 21 + 6.50\nPriya: 14.75\nShared: 12 + 9.50',
  taxLabel: 'Tax',
  taxHelp: 'Leave at 0 if the prices already include tax.',
  tipLabel: 'Tip',
  percent: '%',
  tipOnLabel: 'Tip on',
  tipOnSubtotal: 'Before tax',
  tipOnTotal: 'After tax',
  roundingLabel: 'Round shares',
  roundCents: 'To the cent',
  roundWhole: 'Up to whole',
  sharedName: 'Shared',

  enterSubtotal: 'Enter the bill amount before tax and tip.',
  enterPeople: 'Enter how many people are splitting the bill, at least 1.',
  peopleWhole: 'The number of people must be a whole number.',
  tooManyPeople: (max: number) => `This tool splits a bill between at most ${max} people.`,
  taxRange: 'Enter a tax rate from 0 to 100%.',
  tipRange: 'Enter a tip from 0 to 100%.',
  tooLarge: (max: string) => `The bill is too large. This tool handles bills up to ${max}.`,
  enterItems: 'List what each person had, one person per line, like “Sam: 12.50 + 4”.',
  needsColon: (line: number) =>
    `Line ${line} needs a name, then a colon, then the prices, like “Sam: 12.50 + 4”.`,
  needsName: (line: number) => `Line ${line} starts with a colon. Put the person’s name before it.`,
  hasComma: (line: number, token: string) =>
    `Line ${line}: “${token}” has a comma. Leave out thousands separators, use a dot for decimals (12.50) and put + or spaces between prices.`,
  notAnAmount: (line: number, token: string) =>
    `Line ${line}: “${token}” is not a price. Write prices like 12.50 and separate them with + or spaces.`,
  onlyShared: 'Add at least one person as well as the Shared line.',
  itemsZero: 'The prices add up to zero. Enter at least one price.',

  eachPays: (amount: string) => `Each person pays ${amount}.`,
  unevenPays: (amount: string, low: string) =>
    `Each person pays ${amount} or ${low}: the total does not divide evenly to the cent.`,
  splitBetween: (total: string, people: string) => `${total} split between ${people}.`,
  people: (count: number) => pluralize(count, 'person', 'people'),
  totalBill: 'Total bill',
  subtotal: 'Before tax and tip',
  tax: 'Tax',
  tip: 'Tip',
  perPerson: 'Each pays',
  collected: 'Collected',
  extraCollected: (extra: string) =>
    `Rounding up collects ${extra} more than the bill. Add it to the tip or hand it back.`,
  centsNote:
    'Shares are rounded to the cent. Where the total does not divide exactly, the leftover cents go to the first people listed, so the shares add up to the total exactly.',
  proportionalNote:
    'Tax and tip are shared in proportion to what each person had, so someone with a bigger order pays more of both.',
  shares: 'Shares',
  person: 'Person',
  howMany: 'People',
  food: 'Food and drink',
  taxAndTip: 'Tax and tip',
  pays: 'Pays',
});
