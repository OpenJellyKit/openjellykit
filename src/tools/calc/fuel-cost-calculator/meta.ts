import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'fuel-cost-calculator',
  category: 'calc',
  title: 'Fuel Cost Calculator',
  description:
    'Estimate what a drive costs in fuel from distance, fuel economy and pump price, with round trips and a per-person split.',
  intro:
    'Enter how far you are going, how much fuel your vehicle uses and what fuel costs, and see the price of the journey, how much fuel it takes and what each passenger owes if you share it.\n\nEconomy can be given in litres per 100 km, US or UK miles per gallon, or kilometres per litre, and the price per litre or per gallon, so a figure from a European car manual and a price from an American pump can be mixed freely. Every conversion uses the exact definitions of the mile and both gallons.',
  keywords: [
    'gas cost',
    'petrol cost',
    'diesel cost',
    'trip cost',
    'road trip',
    'mpg',
    'l/100km',
    'split fuel',
    'carpool',
    'mileage',
    'journey cost',
  ],
  related: [
    'calc/electricity-cost-calculator',
    'calc/unit-converter',
    'calc/unit-price-comparison',
    'calc/percentage-calculator',
    'calc/running-pace-calculator',
  ],
  howItWorks: [
    'Your economy figure is converted to litres per 100 km, and the distance to kilometres, using 1 mile = 1.609344 km, 1 US gallon = 3.785411784 L and 1 UK gallon = 4.54609 L.',
    'Fuel needed is distance × litres per 100 km ÷ 100. The cost is that volume, in the unit the price is quoted per, times the price.',
    'A round trip doubles the distance; the per-person figure divides the total evenly between everyone sharing it.',
    'Inputs are kept in the page address, so a trip can be bookmarked or sent as a link.',
  ],
  faq: [
    {
      q: 'Why is my real fuel bill different from the estimate?',
      a: 'Consumption changes with speed, hills, traffic, load, tyre pressure, temperature and air conditioning. Using the average from your own trip computer, rather than the official rating, usually gets much closer.',
    },
    {
      q: 'Is a US gallon the same as a UK gallon?',
      a: 'No. A US gallon is 3.785 litres and a UK (imperial) gallon is 4.546 litres, so 40 mpg in the UK is about 33 mpg in the US. Pick the one your figure or price uses.',
    },
    {
      q: 'Which currency does it use?',
      a: 'Whichever you type. The calculator works with the number you enter for the price, and the cost comes out in the same currency.',
    },
    {
      q: 'Does it work for electric cars?',
      a: 'Not directly: it works in volumes of liquid fuel, not in kilowatt-hours. A plug-in hybrid running on fuel works as normal.',
    },
  ],
});
