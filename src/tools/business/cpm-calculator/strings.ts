import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/cpm-calculator', {
  form: 'Campaign figures',
  result: 'Cost per thousand',
  solveFor: 'Work out',
  cpm: 'CPM',
  spend: 'Spend',
  impressions: 'Impressions',
  spendField: 'Ad spend',
  spendHelp: 'The total cost or budget, in any currency.',
  impressionsHelp: 'How many times the ad is shown.',
  cpmField: 'Cost per 1,000 impressions',
  cpmHelp: 'The price of a thousand views, in the same currency as the spend.',
  enterSpend: 'Enter an ad spend of zero or more.',
  enterImpressions: 'Enter a number of impressions greater than zero.',
  enterImpressionsZero: 'Enter a number of impressions of zero or more.',
  wholeImpressions: 'Impressions are a count: enter a whole number.',
  enterCpm: 'Enter a CPM of zero or more.',
  enterCpmPositive: 'Enter a CPM greater than zero.',
  summary: (spend: string, impressions: string, cpm: string) =>
    `Spend ${spend} for ${impressions} impressions: a CPM of ${cpm}.`,
  perImpression: 'Cost of one impression',
  working: 'Working',
  formula: 'Formula',
  formulaValue: (spend: string, impressions: string, cpm: string) =>
    `${spend} ÷ ${impressions} × 1,000 = ${cpm}`,
  fractional: (exact: string, whole: string) =>
    `The exact answer is ${exact} impressions. The budget pays for ${whole} whole impressions.`,
  currencyNote:
    'Figures carry no currency sign: the CPM is in whatever currency you entered the spend in.',
});
