import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'profit-margin-calculator',
  category: 'business',
  title: 'Profit Margin Calculator',
  description:
    'Get profit, gross margin and markup from a cost and a price, or the price that hits a target margin or markup.',
  intro:
    'Enter what an item costs you and what you sell it for to see the profit, the gross margin and the markup side by side. Or start from the margin or markup you want, and the calculator works out the selling price for you.\n\nMargin and markup are easy to confuse: a 50% markup is only a 33% margin. Seeing both at once, with a table of prices for common margins, makes it harder to underprice by accident.',
  keywords: [
    'gross margin',
    'markup percentage',
    'margin vs markup',
    'selling price',
    'pricing',
    'gross profit',
    'target margin',
    'cost plus',
  ],
  related: [
    'business/markup-calculator',
    'business/break-even-calculator',
    'business/discount-calculator',
    'business/vat-sales-tax-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'Profit is the selling price minus the cost. Gross margin is that profit divided by the selling price; markup is the same profit divided by the cost.',
    'To hit a target margin, the price is the cost divided by one minus the margin: a 40% margin on a cost of 60 needs a price of 60 / 0.6 = 100.',
    'To apply a markup, the price is the cost times one plus the markup: a 50% markup on 60 is 90.',
  ],
  faq: [
    {
      q: 'What is the difference between margin and markup?',
      a: 'Both describe the same profit. Margin compares it with the selling price, markup with the cost. A margin can never reach 100%, but a markup can be any size.',
    },
    {
      q: 'Should the cost include overheads?',
      a: 'For gross margin, use the direct cost of the item: what you paid for it or the materials and labour to make it. Rent and other overheads are usually covered by the gross profit, not added to the cost.',
    },
    {
      q: 'Why is markup shown as not defined?',
      a: 'With a cost of zero there is nothing to divide the profit by, so markup has no value. The margin is still shown, at 100%.',
    },
  ],
});
