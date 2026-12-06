import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/vat-sales-tax-calculator', {
  direction: 'Calculation',
  add: 'Add tax',
  remove: 'Remove tax',
  netAmount: 'Price before tax',
  grossAmount: 'Price including tax',
  rate: 'Tax rate',
  rateHelp: 'The VAT, GST or sales tax rate that applies.',
  form: 'Price and rate',
  result: 'Tax breakdown',
  enterAmount: 'Enter an amount greater than zero.',
  tooLarge: 'That amount is too large to calculate.',
  enterRate: 'Enter a tax rate from 0 to 100%.',
  net: 'Net (before tax)',
  tax: 'Tax',
  gross: 'Gross (including tax)',
  percent: (value: string) => `${value}%`,
  summaryAdd: (net: string, rate: string, gross: string) => `${net} plus ${rate} tax is ${gross}.`,
  summaryRemove: (gross: string, rate: string, net: string) =>
    `${gross} includes ${rate} tax; the price before tax is ${net}.`,
  shares: 'Proportions',
  taxShareOfGross: 'Tax as a share of the gross price',
  multiplier: 'Multiplier',
  multiplierValue: (value: string) => `× ${value}`,
  removeNote: (rate: string, divisor: string, share: string) =>
    `Removing ${rate} tax means dividing by ${divisor}, not taking ${rate} off: the tax is ${share} of a tax-inclusive price.`,
});
