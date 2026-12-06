import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('business/cagr-calculator', {
  formTitle: 'Values',
  resultTitle: 'Growth rate',
  startValue: 'Starting value',
  endValue: 'Ending value',
  period: 'Period',
  periodUnit: 'Period in',
  years: 'Years',
  months: 'Months',
  enterAStart: 'Enter a starting value greater than zero. Growth from zero or below has no rate.',
  negativeEnd: 'The ending value cannot be negative.',
  enterAPeriod: 'Enter a period longer than zero.',
  periodTooLong: 'Enter a period of 100 years or less.',
  tooLarge: 'That growth is too large to express as a yearly rate.',
  cagr: 'Compound annual growth rate',
  cagrHint: (years: string) => `Over ${years} years`,
  totalChange: 'Total change',
  multiple: 'Ending ÷ starting value',
  multipleValue: (value: number) => `${formatNumber(value, 4)}×`,
  percent: (value: number, digits: number) => `${formatNumber(value, digits)}%`,
  signedPercent: (value: number, digits: number) =>
    `${value > 0 ? '+' : ''}${formatNumber(value, digits)}%`,
  wiped:
    'An ending value of zero is a loss of everything, which is −100% a year however long it took.',
  shortPeriod:
    'Over less than a year, annualising stretches the change as if it carried on for a full year. Treat it with care.',
  details: 'Details',
  formulaTitle: 'Working',
  formula: (end: string, start: string, years: string, result: string) =>
    `(${end} ÷ ${start})^(1 ÷ ${years}) − 1 = ${result}`,
  pathTitle: 'Steady path at this rate',
  yearColumn: 'Year',
  valueColumn: 'Value at year end',
  yearsValue: (value: number) => formatNumber(value, 4),
});
