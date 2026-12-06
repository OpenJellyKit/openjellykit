import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/conversion-rate-calculator', {
  form: 'Traffic and results',
  result: 'Conversion rate',
  solveFor: 'Work out',
  rate: 'Rate',
  conversions: 'Conversions',
  visitors: 'Visitors',
  conversionsHelp: 'Sales, sign-ups, downloads: whatever counts as the goal.',
  visitorsHelp: 'Visitors, sessions or clicks, from the same period as the conversions.',
  rateField: 'Conversion rate',
  percentUnit: '%',
  enterVisitors: 'Enter a number of visitors greater than zero.',
  enterConversions: 'Enter a number of conversions of zero or more.',
  enterConversionsPositive: 'Enter a number of conversions greater than zero.',
  wholeVisitors: 'Visitors are a count: enter a whole number.',
  wholeConversions: 'Conversions are a count: enter a whole number.',
  enterRate: 'Enter a conversion rate of zero or more.',
  enterRatePositive: 'Enter a conversion rate greater than zero.',
  percent: (value: string) => `${value}%`,
  summary: (conversions: string, visitors: string, rate: string) =>
    `Conversions ${conversions}, visitors ${visitors}: a conversion rate of ${rate}.`,
  perConversion: 'Visitors per conversion',
  working: 'Working',
  formula: 'Formula',
  formulaValue: (conversions: string, visitors: string, rate: string) =>
    `${conversions} ÷ ${visitors} × 100 = ${rate}%`,
  fractional: (exact: string, rounded: string) =>
    `The exact answer is ${exact}. Counts are whole, so expect about ${rounded}.`,
  overHundred:
    'More conversions than visitors gives a rate over 100%. Check that both figures cover the same period, or whether one visitor can convert more than once.',
});
