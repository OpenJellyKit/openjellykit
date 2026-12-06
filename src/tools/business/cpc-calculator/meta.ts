import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'cpc-calculator',
  category: 'business',
  title: 'CPC Calculator',
  description:
    'Find the average cost per click from ad spend and clicks, or the spend or clicks that go with a given cost per click.',
  intro:
    'Enter what a campaign cost and the clicks it bought, and you get the average cost per click, plus how many clicks every 100 units of spend buys.\n\nSwitch “Work out” to plan instead: the budget a click target needs at the price you expect to pay, or the clicks a fixed budget buys. Figures work in any currency, since no conversion is involved.',
  keywords: [
    'cost per click',
    'pay per click',
    'ppc',
    'average cpc',
    'ad spend',
    'click cost',
    'ad budget',
    'bid',
  ],
  related: [
    'business/ctr-calculator',
    'business/cpm-calculator',
    'business/roas-calculator',
    'business/conversion-rate-calculator',
    'business/roi-calculator',
  ],
  howItWorks: [
    'Cost per click is the total spend divided by the number of clicks.',
    'To plan a budget it multiplies clicks by the cost per click; to find clicks it divides the budget by the cost per click.',
    'Clicks you type must be whole numbers. When clicks are solved, the exact quotient is shown along with the whole clicks the budget pays for.',
  ],
  faq: [
    {
      q: 'Is this the same as my maximum bid?',
      a: 'No. This is the average actually paid. On auction platforms you usually pay less than your maximum bid, so the average cost per click comes out lower than the bid you set.',
    },
    {
      q: 'Which currency does it use?',
      a: 'Whichever you type. The spend and the cost per click share one currency, and the tool never converts or adds a currency sign.',
    },
    {
      q: 'Can the spend be zero?',
      a: 'Yes. Free clicks give a cost per click of zero. Clicks must be greater than zero to work out a cost per click, since the spend is divided by them.',
    },
  ],
});
