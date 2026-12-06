import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'conversion-rate-calculator',
  category: 'business',
  title: 'Conversion Rate Calculator',
  description:
    'Work out the share of visitors who converted, or the conversions or traffic that go with a target rate.',
  intro:
    'Enter how many visitors a page, shop or campaign had and how many of them did what you wanted (bought, signed up, downloaded), and you get the conversion rate as a percentage and how many visitors it takes on average to win one conversion.\n\nSwitch “Work out” to plan: the conversions to expect from a traffic forecast at your usual rate, or the traffic needed to reach a sales goal.',
  keywords: [
    'conversion',
    'cvr',
    'sign-up rate',
    'sales rate',
    'ecommerce conversion',
    'landing page',
    'visitors to customers',
    'funnel',
  ],
  related: [
    'business/ctr-calculator',
    'business/cpc-calculator',
    'business/roas-calculator',
    'business/cpm-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'Conversion rate is conversions divided by visitors, multiplied by 100.',
    'To find conversions it multiplies the visitors by the rate and divides by 100; to find visitors it multiplies the conversions by 100 and divides by the rate.',
    'Counts you type must be whole numbers. A solved count that comes out fractional is shown exactly, with the nearest whole number beside it.',
  ],
  faq: [
    {
      q: 'Should I use visitors or sessions?',
      a: 'Either, as long as you are consistent. Per-visitor rates answer “what share of people converted”; per-session rates count someone who came back three times as three chances. Use the same measure when comparing pages or periods.',
    },
    {
      q: 'Can the rate go over 100%?',
      a: 'Only if conversions outnumber visitors, which happens when one person can convert several times or the figures come from different periods. The tool shows the result but warns about it.',
    },
    {
      q: 'Does it tell me whether a change in rate is significant?',
      a: 'No. It works out the rate for one set of figures. Whether the difference between two rates is real or chance needs a significance test, which takes sample sizes into account.',
    },
  ],
});
