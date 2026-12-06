import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('business/rule-of-72', {
  formTitle: 'Rate',
  resultTitle: 'Time to double',
  annualRate: 'Annual rate of return',
  aYear: '% a year',
  compounding: 'Compounded',
  annually: 'Yearly',
  monthly: 'Monthly',
  daily: 'Daily',
  continuous: 'Continuously',
  compoundingHelp: 'Only the exact answer depends on this. The rules of thumb ignore it.',
  enterARate: 'Enter a rate greater than zero. At 0% money never doubles.',
  rateTooHigh: 'Enter a rate of 1,000% a year or less.',
  rateTooLow: 'Enter a rate of at least 0.0001% a year.',
  estimate: 'Rule of 72 estimate',
  estimateHint: (rate: string) => `72 ÷ ${rate}`,
  exact: 'Exact time',
  exactHint: 'From logarithms',
  error: 'Error of the estimate',
  errorValue: (years: string, percent: string) => `${years} years (${percent}%)`,
  yearsValue: (value: number) => `${formatNumber(value, 2)} years`,
  yearsAndMonths: (years: number, months: number) =>
    `About ${formatNumber(years, 0)} years ${formatNumber(months, 0)} months`,
  otherRules: 'Other rules of thumb',
  rule: (constant: string) => `Rule of ${constant}`,
  workingTitle: 'Working',
  working: (rate: string, estimate: string, exact: string) =>
    `72 ÷ ${rate} = ${estimate}\nln 2 ÷ ln(1 + ${rate}%) = ${exact}`,
  workingMonthly: (rate: string, estimate: string, exact: string) =>
    `72 ÷ ${rate} = ${estimate}\nln 2 ÷ (12 × ln(1 + ${rate}% ÷ 12)) = ${exact}`,
  workingDaily: (rate: string, estimate: string, exact: string) =>
    `72 ÷ ${rate} = ${estimate}\nln 2 ÷ (365 × ln(1 + ${rate}% ÷ 365)) = ${exact}`,
  workingContinuous: (rate: string, estimate: string, exact: string) =>
    `72 ÷ ${rate} = ${estimate}\nln 2 ÷ ${rate}% = ${exact}`,
  highRate:
    'The rule of 72 is a good guide only between about 2% and 20% a year. At this rate, use the exact figure.',
  number: (value: number, digits: number) => formatNumber(value, digits),
});
