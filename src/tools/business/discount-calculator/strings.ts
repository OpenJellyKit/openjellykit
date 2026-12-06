import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/discount-calculator', {
  price: 'Original price',
  discounts: 'Discounts',
  discountsHelp:
    'A percentage such as 20%, or an amount such as 15. Separate several with commas to apply them in order. Write amounts without thousands separators.',
  discountsPlaceholder: '20%, 10%',
  form: 'Price and discounts',
  result: 'Sale price',
  enterPrice: 'Enter a price greater than zero.',
  tooLarge: 'That price is too large to calculate.',
  enterDiscount: 'Enter a discount, such as 20% or 15.',
  tooMany: 'Enter 20 discounts or fewer.',
  tooLong: 'The list of discounts is too long.',
  notADiscount: (text: string) =>
    `“${text}” is not a discount. Write a percentage such as 20% or an amount such as 15.`,
  noSeparators: (text: string) =>
    `“${text}” looks like part of a number with a thousands separator. Write amounts without them, such as 1000.`,
  overHundred: (text: string) => `${text} is more than 100%. A discount cannot exceed the price.`,
  overPrice: (text: string, remaining: string) =>
    `The ${text} discount is more than the ${remaining} left to pay at that point.`,
  finalPrice: 'You pay',
  saved: 'You save',
  totalOff: 'Total discount',
  percent: (value: string) => `${value}%`,
  summary: (price: string, saved: string, off: string) =>
    `You pay ${price}, saving ${saved} (${off} off).`,
  steps: 'Step by step',
  step: 'Step',
  discount: 'Discount',
  amountOff: 'Amount off',
  priceAfter: 'Price after',
  stackNote: (sum: string, real: string) =>
    `Discounts applied one after another do not add up: these total ${sum} on paper but ${real} in fact, because each one comes off an already reduced price.`,
});
