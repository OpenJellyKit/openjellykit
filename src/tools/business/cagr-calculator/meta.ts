import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'cagr-calculator',
  category: 'business',
  title: 'CAGR Calculator',
  description:
    'Work out the compound annual growth rate between a starting and an ending value over any number of years or months.',
  intro:
    'The compound annual growth rate (CAGR) is the single yearly rate that would take a starting value to an ending value if growth were perfectly steady. It is the fair way to compare an investment, a company’s revenue or a market over periods of different lengths, because it smooths out the ups and downs in between.\n\nEnter the two values and the time between them, in years or months. You get the yearly rate, the total change, the working, and a table of what the value would have been at the end of each year on that steady path.',
  keywords: [
    'compound annual growth rate',
    'annualized return',
    'annualised return',
    'average annual growth',
    'revenue growth',
    'investment return',
    'growth rate',
    'yearly growth',
  ],
  related: [
    'business/compound-interest-calculator',
    'business/roi-calculator',
    'business/rule-of-72',
    'business/inflation-calculator',
    'business/sip-calculator',
  ],
  howItWorks: [
    'CAGR = (ending value ÷ starting value)^(1 ÷ years) − 1. A period in months is converted to years by dividing by twelve.',
    'The result is a geometric average, so it is lower than the simple average of yearly returns whenever those returns vary.',
    'The steady-path table multiplies the starting value by (1 + CAGR) once for each whole year; the last row lands on your ending value when the period is a whole number of years.',
  ],
  faq: [
    {
      q: 'How is CAGR different from the average return?',
      a: 'An average of yearly returns overstates growth when returns swing. A year of +50% followed by one of −50% averages 0%, yet 100 becomes 75. CAGR for that is about −13.4% a year, which matches what actually happened.',
    },
    {
      q: 'Does it include money added or withdrawn along the way?',
      a: 'No. CAGR only looks at the two end values. If you added or took out money in between, the rate mixes your deposits with real growth. A money-weighted return (IRR) is the measure for that.',
    },
    {
      q: 'Why can’t the starting value be zero or negative?',
      a: 'Growth from zero has no rate: any ending value is an infinite multiple of nothing. And a ratio between a negative and a positive value has no real root, so the formula has no answer.',
    },
    {
      q: 'What are the limits?',
      a: 'Periods up to 100 years. An ending value of zero is shown as −100% a year.',
    },
  ],
});
