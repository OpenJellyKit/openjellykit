import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'discount-calculator',
  category: 'business',
  title: 'Discount Calculator',
  description:
    'Find the sale price and the amount saved for a percentage or fixed discount, or several discounts applied one after another.',
  intro:
    'Enter the original price and a discount: a percentage such as 25% or a fixed amount such as 10. To stack offers, list them in order, such as “30%, 10%” for an extra 10% off at the till, or “20%, 5” for a percentage followed by a voucher.\n\nThe calculator shows what you pay, what you save and the real total discount, with each step laid out. Stacked percentages never simply add up, and it shows by how much.',
  keywords: [
    'percent off',
    'sale price',
    'price after discount',
    'stacked discounts',
    'coupon',
    'voucher',
    'markdown',
    'how much do i save',
  ],
  related: [
    'calc/percentage-calculator',
    'business/vat-sales-tax-calculator',
    'business/profit-margin-calculator',
    'business/tip-calculator',
    'business/markup-calculator',
  ],
  howItWorks: [
    'A percentage discount takes that share of the price at that point; a fixed discount takes that amount.',
    'Several discounts are applied in the order you list them, each to the price left after the one before. Order matters when percentages and amounts are mixed.',
    'Each discount is rounded to the cent as it is taken, as a till would. The total discount is the saving as a share of the original price.',
  ],
  faq: [
    {
      q: 'Is 20% off and then 10% off the same as 30% off?',
      a: 'No, it is 28% off. The second discount comes off a price that is already 20% lower, so it saves less than 10% of the original.',
    },
    {
      q: 'How do I enter a discount over 999?',
      a: 'Write the amount without a thousands separator, such as 1500. Commas separate discounts, so the tool asks you to rewrite “1,500” rather than guess whether you meant one discount or two.',
    },
    {
      q: 'What if a fixed discount is larger than the price?',
      a: 'The tool stops and says which discount is too large, rather than showing a negative price. A discount of exactly the remaining price brings it to zero.',
    },
  ],
});
