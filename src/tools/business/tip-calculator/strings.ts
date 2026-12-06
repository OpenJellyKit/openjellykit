import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/tip-calculator', {
  bill: 'Bill amount',
  billHelp: 'Enter the amount you want to tip on, with or without tax as is customary.',
  tipPercent: 'Tip',
  people: 'Split between',
  peopleUnit: 'people',
  rounding: 'Rounding',
  exact: 'Exact',
  roundUp: 'Round each share up',
  roundingHelp: 'Rounding up adds to the tip so everyone pays a whole amount.',
  form: 'Bill',
  result: 'Tip and total',
  enterBill: 'Enter a bill amount greater than zero.',
  tooLarge: 'That bill is too large to calculate.',
  enterTip: 'Enter a tip from 0 to 100%.',
  enterPeople: 'Enter a whole number of people from 1 to 100.',
  tip: 'Tip',
  total: 'Total to pay',
  perPerson: 'Each person pays',
  perPersonTip: 'Tip per person',
  effectiveTip: 'Tip as a share of the bill',
  percent: (value: string) => `${value}%`,
  summaryOne: (tip: string, total: string) => `Leave ${tip} as a tip, ${total} in total.`,
  summarySplit: (people: number, each: string) =>
    `${pluralize(people, 'person', 'people')} pay ${each} each.`,
  summaryUneven: (total: string, people: number, low: string, high: string) =>
    `Split ${total} between ${pluralize(people, 'person', 'people')}: ${low} or ${high} each.`,
  unevenSplit: (higher: number, higherAmount: string, lower: number, lowerAmount: string) =>
    `The total does not divide evenly to the cent: ${pluralize(higher, 'person pays', 'people pay')} ${higherAmount} and ${pluralize(lower, 'person pays', 'people pay')} ${lowerAmount}.`,
  roundedNote: (extra: string) => `Rounding up adds ${extra} to the tip.`,
});
