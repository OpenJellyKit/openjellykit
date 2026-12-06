import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'percentage-change-calculator',
  category: 'calc',
  title: 'Percentage Change Calculator',
  description:
    'Find the percent increase or decrease from an old value to a new one, such as a price, a salary or a score.',
  intro:
    'Enter the starting value and the new value to see by what percentage it went up or down. It answers questions like how much a price rose, how far sales fell month on month, or how big a pay rise really was.\n\nThe change is always measured against the starting value, which is why a fall of 50% followed by a rise of 50% does not bring you back where you began.',
  keywords: [
    'percent increase',
    'percent decrease',
    'growth rate',
    'difference between two numbers',
    'price rise',
    'how much did it go up',
    'relative change',
  ],
  faq: [
    {
      q: 'What is the formula for percentage change?',
      a: 'Subtract the old value from the new one, divide by the old value and multiply by 100. From 50 to 75 is (75 − 50) ÷ 50 × 100 = 50%.',
    },
    {
      q: 'Can a decrease be more than 100%?',
      a: 'Only when the new value crosses below zero. A fall of 100% takes a positive value to zero; going from 50 to −25 is a change of −150%, measured against the size of the starting value.',
    },
    {
      q: 'What if the starting value is zero?',
      a: 'A change from zero has no percentage, because it would mean dividing by zero. The calculator says so instead of showing a number.',
    },
  ],
  preset: { of: 'calc/percentage-calculator', values: { mode: 'change' } },
});
