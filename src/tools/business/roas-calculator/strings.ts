import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/roas-calculator', {
  form: 'Campaign figures',
  result: 'Return on ad spend',
  revenue: 'Revenue from ads',
  revenueHelp: 'Sales attributed to the ads, in any currency.',
  spend: 'Ad spend',
  spendHelp: 'What the ads cost, in the same currency.',
  margin: 'Profit margin',
  marginHelp: 'Share of revenue left after the cost of goods, before advertising.',
  percentUnit: '%',
  enterRevenue: 'Enter the revenue as zero or more.',
  enterSpend: 'Enter an ad spend greater than zero.',
  enterMargin: 'Enter a profit margin above 0% and up to 100%.',
  roas: 'ROAS',
  roasPercent: 'ROAS as a percentage',
  breakEven: 'Break-even ROAS',
  breakEvenHint: 'One divided by the margin',
  breakEvenRevenue: 'Revenue needed to break even',
  profit: 'Profit after ad spend',
  loss: 'Loss after ad spend',
  ratio: (value: string) => `${value} : 1`,
  times: (value: string) => `${value}×`,
  percent: (value: string) => `${value}%`,
  summaryProfit: (roas: string, breakEven: string) =>
    `A ROAS of ${roas}, above the break-even of ${breakEven}: the ads pay for themselves.`,
  summaryLoss: (roas: string, breakEven: string) =>
    `A ROAS of ${roas}, below the break-even of ${breakEven}: the ads cost more than the profit they bring.`,
  summaryEven: (roas: string) => `A ROAS of ${roas}, exactly at break-even.`,
  working: 'Working',
  formula: 'Formula',
  formulaValue: (revenue: string, spend: string, roas: string) => `${revenue} ÷ ${spend} = ${roas}`,
  profitFormula: 'Profit formula',
  profitFormulaValue: (revenue: string, margin: string, spend: string, profit: string) =>
    `${revenue} × ${margin}% − ${spend} = ${profit}`,
  attributionNote:
    'ROAS is only as good as the attribution behind the revenue figure. Other costs such as fees, shipping and returns are not included unless your margin already allows for them.',
});
