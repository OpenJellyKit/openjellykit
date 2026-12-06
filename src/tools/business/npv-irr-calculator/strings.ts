import { pluralize } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

const PERIOD_NAMES = {
  year: { one: 'year', other: 'years' },
  quarter: { one: 'quarter', other: 'quarters' },
  month: { one: 'month', other: 'months' },
};

export const s = defineStrings('business/npv-irr-calculator', {
  investment: 'Investment',
  results: 'Results',
  initial: 'Initial investment',
  initialHelp: 'Paid now, at the start. Enter it as a positive amount.',
  rate: 'Discount rate',
  ratePerPeriod: '% a period',
  rateHelp: 'Your cost of capital, or the return you need, for one period.',
  period: 'Period length',
  year: 'Year',
  quarter: 'Quarter',
  month: 'Month',
  flows: 'Cash flows',
  flowsHelp:
    'One amount per period, received at the end of it: on separate lines or separated by spaces or semicolons. A minus sign or (brackets) marks money going out.',
  sampleFlows: '3000\n4200\n6800\n5000',
  enterRate: 'Enter a discount rate between −99% and 1,000%.',
  enterInitial: 'The initial investment cannot be negative. Enter it as a positive amount.',
  amountTooLarge: 'Those amounts are too large to calculate.',
  enterFlows: 'Enter at least one cash flow.',
  tooManyFlows: (max: number) => `Enter at most ${max} cash flows.`,
  notAnAmount: (text: string, position: number) =>
    `“${text}” (cash flow ${position}) is not an amount.`,
  amountHint:
    'Use a dot for decimals. Commas are allowed only as thousands separators, as in 12,500.50.',
  npv: 'Net present value',
  irr: 'Internal rate of return',
  discountedPayback: 'Discounted payback',
  noIrr: 'None',
  noIrrHint: 'The cash flows never change sign.',
  irrNotFound: 'Not found',
  irrNotFoundHint: 'No rate between −99% and 10,000% makes the NPV zero.',
  severalIrr: (count: number) => `${count} rates make the NPV zero`,
  never: 'Not reached',
  neverHint: 'The cash flows do not recover the investment.',
  /** `text` is `count` already formatted, as in "2.4 years". */
  span: (count: number, text: string, period: 'year' | 'quarter' | 'month') =>
    `${text} ${plural(count, PERIOD_NAMES[period])}`,
  flowCount: (count: number) => pluralize(count, 'cash flow'),
  detail: 'Detail',
  pvInflows: 'Present value of money in',
  pvOutflows: 'Present value of money out',
  profitabilityIndex: 'Profitability index',
  simplePayback: 'Simple payback (undiscounted)',
  undiscountedTotal: 'Undiscounted net total',
  allIrrs: 'Every rate that makes the NPV zero',
  timeline: 'Period by period',
  periodColumn: 'Period',
  cashFlow: 'Cash flow',
  discountFactor: 'Discount factor',
  presentValue: 'Present value',
  cumulative: 'Cumulative present value',
  positive: (rate: string) =>
    `At ${rate} the cash flows are worth more than they cost: the NPV is positive.`,
  negative: (rate: string) =>
    `At ${rate} the cash flows are worth less than they cost: the NPV is negative.`,
  zero: (rate: string) => `At ${rate} the cash flows exactly repay their cost.`,
  severalIrrNote:
    'The cash flows change sign more than once, so more than one rate makes the NPV zero. IRR is unreliable here; judge the project by its NPV.',
  timingNote:
    'The initial investment is at period 0 and is not discounted; each cash flow is discounted from the end of its period. A spreadsheet NPV function discounts its first value too, so add the initial investment outside it to match.',
});
