import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ctr-calculator',
  category: 'business',
  title: 'CTR Calculator',
  description:
    'Work out a click-through rate from clicks and impressions, or the clicks or impressions behind a given rate.',
  intro:
    'Enter the clicks an ad, email link or search listing received and how many times it was shown, and you get the click-through rate as a percentage, plus how many impressions it took on average to earn one click.\n\nSwitch “Work out” to solve the other way: the clicks to expect from a planned number of impressions at a typical rate, or the impressions needed to reach a click target.',
  keywords: [
    'click-through rate',
    'click rate',
    'clickthrough',
    'ad clicks',
    'impressions',
    'email click rate',
    'search ctr',
    'ppc',
  ],
  related: [
    'business/cpc-calculator',
    'business/cpm-calculator',
    'business/conversion-rate-calculator',
    'business/roas-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'Click-through rate is clicks divided by impressions, multiplied by 100.',
    'To find clicks, the rate is divided by 100 and multiplied by the impressions; to find impressions, the clicks are multiplied by 100 and divided by the rate.',
    'Clicks and impressions you type must be whole numbers. A solved count that comes out fractional is shown exactly, with the nearest whole number beside it.',
  ],
  faq: [
    {
      q: 'What counts as an impression?',
      a: 'Whatever your ad platform or analytics tool reports as one: usually each time the ad or listing was shown. Use clicks and impressions from the same report and date range, or the rate means little.',
    },
    {
      q: 'What is a good click-through rate?',
      a: 'It depends heavily on the channel, the placement and the audience. Search ads and email links often sit at a few percent, display banners well under one. Compare against your own past campaigns rather than a single industry figure.',
    },
    {
      q: 'Why does it warn about a rate over 100%?',
      a: 'More clicks than impressions usually means the two figures come from different reports or periods, or the platform counts repeat clicks. The tool still shows the figure but flags it.',
    },
  ],
});
