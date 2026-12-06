import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'savings-goal-calculator',
  category: 'business',
  title: 'Savings Goal Calculator',
  description:
    'Find the monthly deposit you need to reach a savings target by a date, or how long your current deposits will take to get there.',
  intro:
    'Set a target, say what you have saved already and the interest rate your savings earn, then choose what to work out: the monthly deposit that reaches the target within a number of years, or how long a monthly deposit you can afford will take.\n\nThe answer comes with the total you will pay in, the interest earned along the way and a year-by-year table of the balance, so you can see how much of the goal your own deposits cover and how much interest does.',
  keywords: [
    'savings target',
    'how much to save',
    'monthly savings',
    'time to save',
    'saving for a house',
    'emergency fund',
    'sinking fund',
    'deposit needed',
  ],
  related: [
    'business/compound-interest-calculator',
    'business/sip-calculator',
    'business/inflation-calculator',
    'business/rule-of-72',
  ],
  howItWorks: [
    'Savings are assumed to earn the stated annual rate compounded monthly, with each deposit paid in at the end of its month.',
    'For the deposit, it solves the future-value equation for the payment that brings what you have now, plus regular deposits and interest, to the target in that many months.',
    'For the time, it finds the first month in which the balance reaches the target, so the answer is never a month short.',
  ],
  faq: [
    {
      q: 'Does it allow for inflation?',
      a: 'No. The target is in today’s money only if you set it that way. For a goal several years off, raise the target by the inflation you expect, or use a rate that is your interest minus inflation.',
    },
    {
      q: 'Why is the final balance slightly above my goal?',
      a: 'When working out the time, it counts whole months, so the last deposit usually takes the balance a little past the target.',
    },
    {
      q: 'What if I already have enough?',
      a: 'It says so. If your current savings would reach the goal on interest alone within the time you set, the deposit needed is zero.',
    },
    {
      q: 'What are the limits?',
      a: 'Rates up to 100% a year and times up to 100 years. A plan that would take longer than 100 years is reported rather than calculated.',
    },
  ],
});
