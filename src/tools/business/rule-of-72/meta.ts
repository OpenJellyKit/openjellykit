import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'rule-of-72',
  category: 'business',
  title: 'Rule of 72 Calculator',
  description:
    'Estimate how many years money takes to double at a given rate with the rule of 72, and compare it with the exact answer.',
  intro:
    'The rule of 72 is a mental shortcut: divide 72 by an annual percentage rate and you get roughly how many years it takes for money to double at that rate. At 8% a year, 72 ÷ 8 is 9 years.\n\nEnter a rate to see the shortcut’s answer beside the exact one worked out with logarithms, how far apart they are, and the rules of 70 and 69.3 that some people prefer. Choose how often interest compounds to see how that moves the exact figure. The same arithmetic tells you how fast inflation halves the value of money.',
  keywords: [
    'doubling time',
    'double my money',
    'years to double',
    'rule of 70',
    'rule of 69',
    'mental math',
    'investment doubling',
    'inflation halving',
  ],
  related: [
    'business/compound-interest-calculator',
    'business/cagr-calculator',
    'business/inflation-calculator',
    'business/savings-goal-calculator',
  ],
  howItWorks: [
    'The estimate is 72 divided by the annual rate in percent.',
    'The exact time solves (1 + r/n)^(n·t) = 2 for t: t = ln 2 ÷ (n × ln(1 + r/n)), where n is the number of compounding periods a year. Continuous compounding gives t = ln 2 ÷ r.',
    'The error is the estimate minus the exact time, in years and as a share of the exact time.',
  ],
  faq: [
    {
      q: 'Why 72?',
      a: 'The exact constant for continuous compounding is 100 × ln 2, about 69.3. For yearly compounding at everyday rates the right figure is a little higher, and 72 is close to it while dividing evenly by 2, 3, 4, 6, 8, 9 and 12, which makes it easy to use in your head.',
    },
    {
      q: 'How accurate is it?',
      a: 'Between about 6% and 10% a year compounded yearly it is within about a tenth of a year, and at 8% it is almost exact. It drifts at very low or very high rates: at 50% it says 1.44 years when the exact answer is about 1.71.',
    },
    {
      q: 'Can I use it for inflation or debt?',
      a: 'Yes. At 4% inflation, prices double, and the value of cash halves, in about 18 years. A debt at 24% a year left unpaid doubles in about 3 years.',
    },
    {
      q: 'What rates does it take?',
      a: 'Any rate from 0.0001% up to 1,000% a year. At 0% money never doubles, so there is no answer to show.',
    },
  ],
});
