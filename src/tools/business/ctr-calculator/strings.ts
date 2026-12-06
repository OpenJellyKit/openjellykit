import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/ctr-calculator', {
  form: 'Campaign figures',
  result: 'Click-through rate',
  solveFor: 'Work out',
  ctr: 'CTR',
  clicks: 'Clicks',
  impressions: 'Impressions',
  ctrField: 'Click-through rate',
  ctrHelp: 'The share of impressions that led to a click.',
  percentUnit: '%',
  impressionsHelp: 'How many times the ad or link was shown.',
  enterImpressions: 'Enter a number of impressions greater than zero.',
  enterClicks: 'Enter a number of clicks of zero or more.',
  enterClicksPositive: 'Enter a number of clicks greater than zero.',
  enterCtr: 'Enter a click-through rate of zero or more.',
  enterCtrPositive: 'Enter a click-through rate greater than zero.',
  wholeImpressions: 'Impressions are a count: enter a whole number.',
  wholeClicks: 'Clicks are a count: enter a whole number.',
  percent: (value: string) => `${value}%`,
  summary: (clicks: string, impressions: string, ctr: string) =>
    `Clicks ${clicks}, impressions ${impressions}: a click-through rate of ${ctr}.`,
  oneIn: 'One click for every',
  oneInValue: (impressions: string) => `${impressions} impressions`,
  working: 'Working',
  formula: 'Formula',
  formulaValue: (clicks: string, impressions: string, ctr: string) =>
    `${clicks} ÷ ${impressions} × 100 = ${ctr}%`,
  fractional: (exact: string, rounded: string) =>
    `The exact answer is ${exact}. Counts are whole, so expect about ${rounded}.`,
  overHundred:
    'More clicks than impressions gives a rate over 100%. Check that both figures cover the same ads and dates.',
});
