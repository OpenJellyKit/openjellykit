import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'roas-calculator',
  category: 'business',
  title: 'ROAS Calculator',
  description:
    'Work out the return on ad spend from attributed revenue and spend, and the break-even ROAS for your profit margin.',
  intro:
    'Enter the revenue your ads brought in and what they cost to get the return on ad spend, as a ratio (4.2 : 1) and as a percentage (420%).\n\nA ROAS above 1 does not mean the ads made money: the products cost something too. Add your profit margin before advertising and the tool works out the break-even ROAS, the revenue needed to cover the spend, and the profit or loss left once the ads are paid for.',
  keywords: [
    'return on ad spend',
    'ad efficiency',
    'break-even roas',
    'ppc profit',
    'advertising return',
    'target roas',
    'ecommerce ads',
    'margin',
  ],
  related: [
    'business/roi-calculator',
    'business/cpc-calculator',
    'business/conversion-rate-calculator',
    'business/profit-margin-calculator',
    'business/break-even-calculator',
    'business/ctr-calculator',
  ],
  howItWorks: [
    'ROAS is the revenue attributed to the ads divided by the ad spend. Multiplied by 100 it is the same figure as a percentage.',
    'Break-even ROAS is one divided by the profit margin: at a 40% margin, every unit of spend has to bring in 2.5 units of revenue to pay for itself.',
    'Profit after ad spend is the revenue multiplied by the margin, minus the spend.',
  ],
  faq: [
    {
      q: 'What is the difference between ROAS and ROI?',
      a: 'ROAS compares revenue with ad spend only. ROI compares profit with the whole investment. A campaign can have a healthy-looking ROAS and still lose money once the cost of the goods is counted, which is why this tool asks for your margin.',
    },
    {
      q: 'Which margin should I enter?',
      a: 'The share of each sale left after the cost of the goods (and, if you want them counted, fees, shipping and returns) but before advertising. A product sold for 100 that costs 60 to make and deliver has a 40% margin.',
    },
    {
      q: 'Why does it need a spend greater than zero?',
      a: 'ROAS divides the revenue by the spend, so a spend of zero has no ratio. The margin must be above 0% for the same reason: break-even divides by it.',
    },
  ],
});
