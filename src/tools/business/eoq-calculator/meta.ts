import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'eoq-calculator',
  category: 'business',
  title: 'EOQ Calculator',
  description:
    'Work out the economic order quantity, safety stock and reorder point for an item from its demand, order cost and holding cost.',
  intro:
    'Enter how many units of an item you use in a year, what it costs to place one order and what it costs to keep one unit in stock for a year. The calculator gives the economic order quantity: the order size at which ordering and holding costs together are lowest, with how often you would order and what it costs per year.\n\nAdd the supplier lead time, how much daily demand varies and the service level you want, and it also gives the safety stock to keep and the stock level at which to reorder. A table shows how much more a smaller or larger order size would cost.',
  keywords: [
    'economic order quantity',
    'reorder point',
    'safety stock',
    'inventory management',
    'order size',
    'stock control',
    'wilson formula',
    'holding cost',
    'carrying cost',
    'lead time demand',
    'service level',
  ],
  related: [
    'business/break-even-calculator',
    'business/profit-margin-calculator',
    'business/markup-calculator',
    'business/cash-flow-forecast',
    'calc/unit-price-comparison',
  ],
  howItWorks: [
    'The economic order quantity is the square root of 2 × annual demand × cost per order ÷ holding cost per unit per year. At that size the yearly ordering cost and the yearly holding cost are equal.',
    'Because you order whole units, the headline quantity is whichever whole number next to the exact figure costs less per year.',
    'Safety stock is the z-score of the chosen service level × the daily standard deviation of demand × the square root of the lead time in days. It is rounded up to whole units.',
    'The reorder point is average daily demand × lead time, plus the safety stock, rounded up to whole units.',
  ],
  faq: [
    {
      q: 'What should I count as holding cost?',
      a: 'Everything it costs to keep one unit for a year: storage space, insurance, shrinkage and spoilage, and the return you give up on the money tied up in stock. It is often estimated as 15% to 30% of the unit price.',
    },
    {
      q: 'What does the service level mean here?',
      a: 'It is the chance of not running out during one replenishment cycle, assuming daily demand is roughly normally distributed and independent from day to day. Higher levels need more safety stock, and the amount grows quickly above 99%.',
    },
    {
      q: 'Does it handle quantity discounts or variable lead times?',
      a: 'No. It uses the classic model: steady average demand, a fixed cost per order, a fixed lead time and no price breaks. If your supplier offers discounts at certain quantities, compare the total cost at those sizes yourself using the table as a guide.',
    },
    {
      q: 'Why is the total cost so flat near the EOQ?',
      a: 'The cost curve is shallow around its lowest point, so ordering somewhat more or less than the EOQ costs little extra. The comparison table shows this, which is why rounding to a pack or pallet size is usually fine.',
    },
  ],
});
