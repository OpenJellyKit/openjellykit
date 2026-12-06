import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export type PeriodUnit = 'years' | 'quarters' | 'months';

export const s = defineStrings('business/payback-period-calculator', {
  investment: 'Initial investment',
  investmentHelp: 'What you spend up front, before the first cash flow comes in.',
  pattern: 'Cash flows',
  even: 'Same each period',
  varied: 'Different each period',
  perPeriod: 'Cash flow per period',
  periods: 'Number of periods',
  flows: 'Cash flow for each period',
  flowsHelp:
    'One amount per line, in order. Use a minus sign for a period that costs money. Commas between thousands are fine.',
  flowsPlaceholder: '20000\n30000\n35000',
  sampleFlows: '18000\n26000\n32000\n35000\n35000\n30000',
  period: 'Each period is',
  years: 'A year',
  quarters: 'A quarter',
  months: 'A month',
  discountRate: 'Discount rate per year',
  discountHelp:
    'Your cost of capital or required return, for the discounted payback. At 0 both paybacks are the same.',
  form: 'Investment and cash flows',
  result: 'Payback',
  enterInvestment: 'Enter an initial investment of zero or more.',
  enterRate: 'Enter a discount rate from 0 to 100 percent.',
  enterPerPeriod: 'Enter a cash flow per period.',
  enterPeriods: (max: number) => `Enter a whole number of periods from 1 to ${max}.`,
  noFlows: 'Enter at least one cash flow, one amount per line.',
  tooManyFlows: (max: number) => `Enter at most ${max} cash flows.`,
  badFlow: (text: string, line: number) => `“${text}” on line ${line} is not an amount.`,
  tooLarge: 'Those amounts are too large to calculate.',
  paybackLabel: 'Payback period',
  discountedLabel: 'Discounted payback',
  netCash: 'Net cash after all periods',
  npv: 'Net present value',
  never: 'Not reached',
  neverHint: 'Not within the periods entered',
  duration: (value: string, unit: PeriodUnit) =>
    value === '1'
      ? unit === 'years'
        ? '1 year'
        : unit === 'quarters'
          ? '1 quarter'
          : '1 month'
      : unit === 'years'
        ? `${value} years`
        : unit === 'quarters'
          ? `${value} quarters`
          : `${value} months`,
  yearsMonths: (years: number, months: number) =>
    `About ${pluralize(years, 'year')} and ${pluralize(months, 'month')}`,
  yearsHint: (value: string) => (value === '1' ? 'About 1 year' : `About ${value} years`),
  summaryBoth: (simple: string, discounted: string) =>
    `The investment pays for itself in ${simple}, or ${discounted} once its cash flows are discounted.`,
  summarySimpleOnly: (simple: string) =>
    `The investment pays for itself in ${simple}, but not within the periods entered once its cash flows are discounted.`,
  summaryNever: (count: number, unit: PeriodUnit) =>
    `The cash flows entered do not recover the investment within ${
      unit === 'years'
        ? pluralize(count, 'year')
        : unit === 'quarters'
          ? pluralize(count, 'quarter')
          : pluralize(count, 'month')
    }.`,
  summaryFree: 'There is nothing to pay back: the initial investment is zero.',
  fallsBack: (period: number) =>
    `The running total drops below zero again in period ${period}, so the investment is not recovered for good at the payback point. Check the later cash flows.`,
  perPeriodRate: (rate: string) =>
    `Each period is discounted at ${rate}%, the equivalent of the yearly rate.`,
  tableTitle: 'Cash flows period by period',
  colPeriod: 'Period',
  colFlow: 'Cash flow',
  colCumulative: 'Running total',
  colDiscounted: 'Present value',
  colCumulativeDiscounted: 'Discounted running total',
  start: 'Start',
});
