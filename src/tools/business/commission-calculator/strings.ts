import { defineStrings } from '@/lib/strings';

export const s = defineStrings('business/commission-calculator', {
  sales: 'Sales',
  salesHelp: 'Total sales for the period the commission is paid on.',
  structure: 'Commission',
  flat: 'Flat rate',
  tiered: 'Tiered',
  rate: 'Commission rate',
  tiers: 'Tiers',
  tiersHelp:
    'One tier per line: the sales amount it starts at, a colon, then its rate in percent. Commas in amounts are read as thousands separators.',
  tiersPlaceholder: '0: 2\n50,000: 4\n100,000: 6',
  tiersDefault: '0: 2\n50,000: 4\n100,000: 6',
  method: 'Tier rates apply to',
  marginal: 'Only the sales in each tier',
  whole: 'All sales, at the highest tier reached',
  basePay: 'Base pay',
  basePayHelp: 'Optional. Salary or draw for the same period.',
  form: 'Sales and plan',
  result: 'Payout',
  enterSales: 'Enter sales of zero or more.',
  enterRate: 'Enter a commission rate from 0 to 100%.',
  enterBasePay: 'Enter base pay of zero or more.',
  tooLarge: 'Those amounts are too large to calculate.',
  enterTiers: 'Enter at least one tier, such as “0: 5”.',
  tooManyTiers: 'Enter 50 tiers or fewer.',
  tooLong: 'The tier list is too long. Keep it under 2,000 characters.',
  badLine: (line: number, text: string) =>
    `Line ${line} (“${text}”) is not a tier. Write the starting amount, a colon and the rate, such as “50,000: 4”.`,
  badRate: (line: number) => `The rate on line ${line} must be from 0 to 100%.`,
  notAscending: (line: number) =>
    `The tier on line ${line} must start at a higher amount than the one before it.`,
  totalPay: 'Total pay',
  commission: 'Commission',
  base: 'Base pay',
  effectiveRate: 'Effective commission rate',
  summary: (total: string, commission: string) =>
    `Total pay is ${total}, of which ${commission} is commission.`,
  percent: (value: string) => `${value}%`,
  breakdown: 'Tier by tier',
  tierRange: 'Tier',
  tierRate: 'Rate',
  inTier: 'Sales counted',
  earned: 'Commission',
  rangeFrom: (from: string) => `${from} and up`,
  rangeBetween: (from: string, to: string) => `${from} to ${to}`,
  belowFirst: (from: string) =>
    `Sales below ${from}, where the first tier starts, earn no commission.`,
  wholeNote:
    'Every sale is paid at the rate of the highest tier reached, so crossing a threshold can raise the payout sharply.',
});
