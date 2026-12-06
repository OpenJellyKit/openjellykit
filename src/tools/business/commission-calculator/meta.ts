import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'commission-calculator',
  category: 'business',
  title: 'Commission Calculator',
  description:
    'Work out sales commission at a flat rate or across tiered brackets, then add base pay for the total payout.',
  intro:
    'Enter the sales for the period and the commission plan. A flat plan pays one rate on everything. A tiered plan lists the amount each tier starts at and its rate, and you choose how the tiers work: each rate on only the sales inside its tier, or the highest rate reached on all sales.\n\nAdd base pay to see the total, the effective commission rate and a tier-by-tier breakdown you can check against a pay slip or a commission statement.',
  keywords: [
    'sales commission',
    'commission rate',
    'tiered commission',
    'commission brackets',
    'sales bonus',
    'payout',
    'base plus commission',
    'quota',
  ],
  related: [
    'business/salary-converter',
    'business/revenue-calculator',
    'business/profit-margin-calculator',
    'business/freelance-rate-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'A flat plan multiplies sales by the rate.',
    'In a tiered plan where rates apply to each tier, sales are split at the thresholds, like income tax bands, and each slice is paid at its own rate.',
    'In a plan where the highest tier applies to all sales, the rate of the last threshold reached is paid on the whole amount. A threshold counts as reached when sales equal it.',
    'Sales below the first tier’s starting amount earn nothing, which models a quota. Base pay is added to the commission for the total.',
  ],
  faq: [
    {
      q: 'Which tier method does my plan use?',
      a: 'Check the plan document. If it says something like “4% on sales between 50,000 and 100,000”, each rate applies only to its tier. If it says “reach 100,000 and earn 6% on all sales”, choose the highest tier on all sales.',
    },
    {
      q: 'How do I write the tiers?',
      a: 'One line per tier: the sales amount where it starts, a colon, and the rate, such as “50,000: 4”. Lines must go from the lowest amount to the highest. Up to 50 tiers.',
    },
    {
      q: 'Does it deduct tax?',
      a: 'No. The figures are gross, before any tax or deductions, and the tool does not know any country’s tax rules.',
    },
  ],
});
