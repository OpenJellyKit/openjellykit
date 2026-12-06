import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'cpm-calculator',
  category: 'business',
  title: 'CPM Calculator',
  description:
    'Work out the cost per thousand impressions from spend and views, or how many impressions a budget buys at a CPM.',
  intro:
    'CPM is the price of a thousand ad impressions, the usual way display, video and social placements are priced and compared. Enter what a campaign cost and how many impressions it delivered to get its CPM and the cost of a single view.\n\nSwitch “Work out” to plan a buy: the impressions a fixed budget gets at a quoted CPM, or the budget needed to reach an impression target.',
  keywords: [
    'cost per mille',
    'cost per thousand',
    'cost per 1000 impressions',
    'ad impressions',
    'media buying',
    'display ads',
    'ad budget',
    'ecpm',
  ],
  related: [
    'business/cpc-calculator',
    'business/ctr-calculator',
    'business/roas-calculator',
    'business/conversion-rate-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'CPM is the spend divided by the impressions, multiplied by 1,000.',
    'To find impressions it divides the budget by the CPM and multiplies by 1,000; to find the spend it multiplies the CPM by the impressions and divides by 1,000.',
    'Impressions you type must be whole numbers. When impressions are solved, the whole number the budget pays for is shown beside the exact figure.',
  ],
  faq: [
    {
      q: 'What does the M in CPM stand for?',
      a: 'Mille, Latin for thousand. CPM is the cost per mille: the price of 1,000 impressions, whatever the currency.',
    },
    {
      q: 'Is this the same as eCPM?',
      a: 'The arithmetic is the same. eCPM usually describes what a publisher earned per thousand impressions rather than what an advertiser paid, so enter earnings in place of spend.',
    },
    {
      q: 'Which currency does it use?',
      a: 'Whichever you type. The spend and the CPM share one currency, and the tool never converts or adds a currency sign.',
    },
  ],
});
