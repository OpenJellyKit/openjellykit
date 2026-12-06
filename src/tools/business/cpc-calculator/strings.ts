import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/cpc-calculator', {
  form: 'Campaign figures',
  result: 'Cost per click',
  solveFor: 'Work out',
  cpc: 'CPC',
  spend: 'Spend',
  clicks: 'Clicks',
  spendField: 'Ad spend',
  spendHelp: 'What the clicks cost in total, in any currency.',
  cpcField: 'Cost per click',
  cpcHelp: 'The average price of one click, in the same currency as the spend.',
  enterSpend: 'Enter an ad spend of zero or more.',
  enterClicks: 'Enter a number of clicks greater than zero.',
  enterClicksZero: 'Enter a number of clicks of zero or more.',
  wholeClicks: 'Clicks are a count: enter a whole number.',
  enterCpc: 'Enter a cost per click of zero or more.',
  enterCpcPositive: 'Enter a cost per click greater than zero.',
  summary: (spend: string, clicks: string, cpc: string) =>
    `Spend ${spend} over ${clicks} clicks: an average cost per click of ${cpc}.`,
  clicksPerHundred: 'Clicks for every 100 spent',
  working: 'Working',
  formula: 'Formula',
  formulaValue: (spend: string, clicks: string, cpc: string) => `${spend} ÷ ${clicks} = ${cpc}`,
  fractional: (exact: string, rounded: string) =>
    `The exact answer is ${exact} clicks. The budget pays for ${rounded} whole clicks.`,
  currencyNote:
    'Figures carry no currency sign: the cost per click is in whatever currency you entered the spend in.',
});
