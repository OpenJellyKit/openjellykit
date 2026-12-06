import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'roi-calculator',
  category: 'business',
  title: 'ROI Calculator',
  description:
    'Work out the return on an investment and its annualized rate from what you put in, what you got back and how long it took.',
  intro:
    'Enter the amount invested, the final value and how long you held it. You get the total return on investment as a percentage, the gain or loss in money, and the annualized return: the steady yearly rate that would have produced the same result.\n\nThe annualized figure is what makes investments held for different lengths of time comparable. A 50% return over ten years is far weaker than 30% over two.',
  keywords: [
    'return on investment',
    'annualized return',
    'investment return',
    'gain percentage',
    'profit percentage',
    'payback',
    'compound annual return',
  ],
  related: [
    'business/cagr-calculator',
    'business/compound-interest-calculator',
    'business/inflation-calculator',
    'business/break-even-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'Return on investment is the gain (final value minus amount invested) divided by the amount invested.',
    'The annualized return is the final value divided by the amount invested, raised to the power of one over the years held, minus one. It assumes gains compound.',
    'Months count as twelfths of a year and days as 1/365.25 of a year.',
  ],
  faq: [
    {
      q: 'What should count as the amount invested and the final value?',
      a: 'Put every cost into the amount invested, including fees and commissions. For the final value, include the sale price or current value plus any dividends, interest or rent received along the way.',
    },
    {
      q: 'Why is the annualized return so large for a short period?',
      a: 'Annualizing assumes the same pace continues all year, compounded. A 10% gain in one month becomes over 200% a year, which is rarely realistic. The tool warns when the period is under a year.',
    },
    {
      q: 'Does it account for tax or inflation?',
      a: 'No. Both figures are nominal and before tax. Use the inflation calculator to see what the final value is worth in today’s money.',
    },
  ],
});
