import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'inflation-calculator',
  category: 'business',
  title: 'Inflation Calculator',
  description:
    'See what an amount will cost in future years and how much buying power it loses at an inflation rate you choose.',
  intro:
    'Enter an amount, an annual inflation rate and a number of years. The calculator shows what the same goods would cost at the end of the period, what your money would be worth in today’s prices, and how much purchasing power that represents, with a year-by-year table.\n\nIt does not look up official price indexes: the rate is your assumption, so try a few to see the range. Use a negative rate to model deflation.',
  keywords: [
    'purchasing power',
    'cost of living',
    'future value of money',
    'real value',
    'cpi',
    'price increase',
    'deflation',
    'buying power',
  ],
  related: [
    'business/compound-interest-calculator',
    'business/salary-converter',
    'business/roi-calculator',
    'business/rule-of-72',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'Prices are assumed to rise by the same percentage every year, compounding: after n years the price level is (1 + rate) to the power n.',
    'The future cost is the amount multiplied by that factor. The real value is the amount divided by it: what the same money buys in today’s prices.',
    'Purchasing power lost is one minus the real value as a share of the amount. Part years use the exact period; the table lists whole years.',
  ],
  faq: [
    {
      q: 'Where does the inflation rate come from?',
      a: 'From you. The tool has no live price data and makes no network requests. Many central banks target about 2% a year, but actual inflation varies widely by country and decade, so try several rates.',
    },
    {
      q: 'Why is the loss smaller than the rate times the years?',
      a: 'Because the effect compounds on a shrinking real value. At 3% for 10 years prices rise by about 34%, and money loses about 26% of its buying power, not 30%.',
    },
    {
      q: 'Are my figures sent anywhere?',
      a: 'No. The arithmetic runs in this tab. The inputs are kept in the page address so you can bookmark them; that part of an address is never sent to a server.',
    },
  ],
});
