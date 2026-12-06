import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'break-even-calculator',
  category: 'business',
  title: 'Break-Even Calculator',
  description:
    'Find how many units you must sell, and how much revenue you need, to cover fixed and variable costs.',
  intro:
    'Enter your fixed costs for a period, the price you sell each unit for and what each unit costs you to make or deliver. The calculator gives the break-even point in units and in revenue, the contribution each sale makes, and a table of profit or loss at volumes from zero to twice the break-even point.\n\nAdd a target profit to see the volume needed to earn it. Useful for pricing a product, testing a business plan or checking whether a campaign can pay for itself.',
  keywords: [
    'break even point',
    'breakeven',
    'contribution margin',
    'fixed costs',
    'variable costs',
    'units to sell',
    'cvp analysis',
    'target profit',
  ],
  related: [
    'business/profit-margin-calculator',
    'business/markup-calculator',
    'business/roi-calculator',
    'business/revenue-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'Each unit sold contributes its price minus its variable cost towards the fixed costs. That difference is the contribution per unit.',
    'The break-even volume is the fixed costs divided by the contribution per unit. Because you cannot sell part of a unit, the headline figure is rounded up to the next whole unit.',
    'Break-even revenue is the exact break-even volume times the price. A target profit is added to the fixed costs to find the volume that earns it.',
  ],
  faq: [
    {
      q: 'What if my price is lower than the variable cost?',
      a: 'Then every sale loses money and there is no break-even point. The tool says so instead of showing a figure.',
    },
    {
      q: 'Is there a chart?',
      a: 'Not yet. The table of profit at volumes from zero to twice the break-even point shows the same picture in figures: the loss shrinking to zero and turning into profit.',
    },
    {
      q: 'Does it work for services or subscriptions?',
      a: 'Yes. A unit can be an hour billed, a project or a month of a subscription, as long as the price and the variable cost are per that same unit.',
    },
  ],
});
