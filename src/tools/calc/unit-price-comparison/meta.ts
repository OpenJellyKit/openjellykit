import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'unit-price-comparison',
  category: 'calc',
  title: 'Unit Price Comparison',
  description:
    'Compare up to four packs of different sizes and prices to see which is the best value per kilogram, litre or item.',
  intro:
    'Is the big box really cheaper? Enter the price and size of up to four packs and see each one priced per kilogram, litre, item or any unit you pick, which pack wins, and how much more the others cost per unit.\n\nSizes can be mixed freely within a kind: grams against kilograms, ounces against pounds, millilitres against litres and US fluid ounces. Weight, volume and counts are kept apart, because a price per kilogram and a price per litre cannot be compared.',
  keywords: [
    'price per kg',
    'price per ounce',
    'best value',
    'bulk buy',
    'grocery',
    'cost per unit',
    'which is cheaper',
    'shopping',
    'value for money',
    'price per litre',
  ],
  related: [
    'calc/percentage-calculator',
    'calc/unit-converter',
    'calc/fuel-cost-calculator',
    'business/discount-calculator',
  ],
  howItWorks: [
    'Each size is converted to grams, millilitres or items using exact definitions (1 oz = 28.349523125 g, 1 lb = 453.59237 g, 1 US fl oz = 29.5735295625 ml).',
    'Price per unit is the price divided by that amount, scaled to the unit you chose. Automatic uses per kilogram, per litre or per item.',
    'The pack with the lowest unit price is the best value. Others show how much more they cost per unit; packs within rounding of each other count as a tie.',
    'A pack with its price or size at 0 is left out, so you can compare two or three packs as easily as four.',
  ],
  faq: [
    {
      q: 'How do I enter a multipack?',
      a: 'Enter the total amount: six 330 ml cans are 1980 ml, and two 500 g bags are 1 kg. Or choose items as the unit and enter how many are in the pack.',
    },
    {
      q: 'Why can I not compare a pack in grams with one in millilitres?',
      a: 'Weight and volume are different quantities, and how they relate depends on the product: a litre of oil and a litre of honey weigh different amounts. Enter both in the same kind of unit.',
    },
    {
      q: 'Which currency does it use?',
      a: 'Any. Enter every price in the same currency and the unit prices come out in that currency.',
    },
    {
      q: 'Is the cheapest per unit always the right buy?',
      a: 'Not always. A bigger pack only saves money if you use it before it goes off, and a deal that needs storage space or ties up cash may not be worth the saving.',
    },
  ],
});
