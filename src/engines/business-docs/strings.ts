import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/business-docs', {
  quantity: 'Quantity',
  unitPrice: 'Unit price',
  discount: 'Discount',
  tax: 'Tax rate',
  amountPaid: 'Amount paid',
  notANumber: (what: string, text: string) =>
    `${what} “${text}” is not a number. Use digits with a dot or a comma for decimals, and no thousands separators.`,
  tooManyDecimals: (what: string, places: number) =>
    `${what} has more than ${places} decimal places.`,
  tooLong: (what: string) => `${what} is too long a number.`,
  negative: (what: string) => `${what} cannot be negative.`,
  overHundred: (what: string) => `${what} cannot be more than 100%.`,
  onLine: (line: number) => `On line ${line}.`,
  badCurrency: (code: string) =>
    `“${code}” is not a currency code. Use three letters, such as USD, EUR or JPY.`,
  tooLarge: 'These amounts are too large to add up exactly. Keep totals under a trillion.',
  tooManyLines: (max: number) => `A document can have up to ${max} lines.`,
  draftUnreadable: 'This file is not a saved document draft.',
  draftNewer: 'This draft was saved by a newer version of this tool.',
  draftTooBig: (field: string, max: number) =>
    `The draft’s “${field}” is longer than ${max} characters.`,
});
