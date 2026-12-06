import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'markup-calculator',
  category: 'business',
  title: 'Markup Calculator',
  description:
    'Add a markup percentage to a unit cost to get the selling price, and see what gross margin that price gives you.',
  intro:
    'Retailers and trades often price by marking up what they paid: cost plus 30%, cost plus 100%. Enter the unit cost and your markup and this page shows the selling price, the profit per unit and the margin that price really represents.\n\nThe margin is always lower than the markup, which matters when a supplier, a lender or an accountant asks for margin. Switch the starting point to a target margin or a known price at any time; the cost stays as you entered it.',
  keywords: [
    'cost plus pricing',
    'mark up',
    'keystone pricing',
    'wholesale to retail',
    'retail price',
    'price from cost',
    'markup to margin',
  ],
  faq: [
    {
      q: 'How do I turn a markup into a price?',
      a: 'Multiply the cost by one plus the markup. A 30% markup on a cost of 20 is 20 × 1.3 = 26. Doubling the cost, sometimes called keystone pricing, is a 100% markup.',
    },
    {
      q: 'Why is my margin lower than my markup?',
      a: 'Markup is profit divided by cost; margin is the same profit divided by the larger selling price. A 100% markup is a 50% margin, and a 25% markup is a 20% margin.',
    },
    {
      q: 'Can I enter a negative markup?',
      a: 'Yes, down to just above -100%, to see the price and loss when selling below cost, such as in a clearance sale.',
    },
  ],
  preset: { of: 'business/profit-margin-calculator', values: { mode: 'markup' } },
});
