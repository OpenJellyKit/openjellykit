import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'revenue-calculator',
  category: 'business',
  title: 'Revenue Calculator',
  description:
    'Project monthly and total revenue from a unit price, a starting sales volume and a steady monthly growth rate.',
  intro:
    'Enter what you charge per unit, how many units you expect to sell in the first month and how fast that volume grows each month. The calculator projects revenue month by month for up to ten years, with the total, the final month and the annual run rate it implies.\n\nUse it to sanity-check a sales forecast, compare growth scenarios or see what a pricing change does to the year. It is a simple model: one price, one growth rate, no seasonality or churn.',
  keywords: [
    'sales forecast',
    'revenue projection',
    'monthly growth',
    'run rate',
    'sales projection',
    'mrr',
    'income forecast',
    'turnover',
  ],
  related: [
    'business/break-even-calculator',
    'business/profit-margin-calculator',
    'business/commission-calculator',
    'business/roi-calculator',
    'business/cagr-calculator',
  ],
  howItWorks: [
    'Revenue in each month is the price times the units sold that month.',
    'Units grow by the same percentage every month, compounding: month n sells the starting volume times (1 + growth) to the power n − 1.',
    'The annual run rate is the final month’s revenue times twelve: what a year would bring in if sales stayed at that level.',
  ],
  faq: [
    {
      q: 'Is the growth rate applied to revenue or to units?',
      a: 'To units. The price stays fixed, so revenue grows at the same rate as volume. To model a price rise as well, run the projection again with the new price.',
    },
    {
      q: 'Why are units shown with decimals?',
      a: 'Growth compounds on the unit count, so the projection carries fractions of units rather than rounding each month. Over a forecast this keeps the total honest; real sales will of course be whole.',
    },
    {
      q: 'How far ahead can I project?',
      a: 'Up to 120 months. Beyond a few years, a constant growth rate becomes a strong assumption, so treat long projections as illustrations.',
    },
  ],
});
