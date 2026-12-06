import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'electricity-cost-calculator',
  category: 'calc',
  title: 'Electricity Cost Calculator',
  description:
    'Estimate what an appliance costs to run per day, week, month and year from its wattage, hours of use and your price per kWh.',
  intro:
    'Enter how many watts a device draws, how many hours a day and days a week it runs, and what you pay for a kilowatt-hour. The calculator shows the energy it uses and what that costs for a day of use, a week, an average month and a year.\n\nSet the number of devices to price several identical ones at once, such as a row of light bulbs, and add your currency symbol if you like. It works in any currency, because it only multiplies by the price you give it.',
  keywords: [
    'energy cost',
    'power consumption',
    'kwh cost',
    'appliance running cost',
    'watts to kwh',
    'electric bill',
    'energy usage',
    'cost to run',
    'wattage',
  ],
  related: [
    'calc/unit-converter',
    'calc/percentage-calculator',
    'calc/fuel-cost-calculator',
    'calc/unit-price-comparison',
  ],
  howItWorks: [
    'Energy in kWh is watts × hours × number of devices ÷ 1,000. Cost is that energy multiplied by your price per kWh.',
    'A year is 365.25 days, so leap years are averaged in, and a month is a twelfth of a year. Days used per week scale the yearly figure.',
    'Results are rounded to two decimals for money and three for energy; nothing is rounded before the final step.',
  ],
  faq: [
    {
      q: 'Where do I find the wattage?',
      a: 'On the rating plate or the power supply, or in the manual. If only amps are given, multiply by your mains voltage (for example 230 V or 120 V) for an approximate figure.',
    },
    {
      q: 'Why is my real bill different?',
      a: 'The rated power is usually a maximum, and devices like fridges and heaters switch on and off. Your bill also includes standing charges and taxes, which this calculator leaves out.',
    },
    {
      q: 'Which currency does it use?',
      a: 'Whichever your price is in. The symbol box only changes how results are written; it does not convert anything.',
    },
  ],
  limits: { maxTextBytes: 64 },
});
