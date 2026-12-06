import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'percentage-calculator',
  category: 'calc',
  title: 'Percentage Calculator',
  description:
    'Work out a percentage of a number, percentage change, and what percent one value is of another, with the formula shown for each.',
  intro:
    'Answer the four percentage questions that come up constantly: what is X% of a number, what percent one number is of another, how much something changed between two values, and what a number becomes after a percentage increase or decrease.\n\nEach answer comes with the formula filled in with your numbers, so you can check the working or reuse it in a spreadsheet.',
  keywords: [
    'percent',
    'percentage',
    'percent of',
    'percentage change',
    'percentage increase',
    'percentage decrease',
    'discount',
    'markup',
    'ratio',
    'percent difference',
    'tip',
  ],
  related: [
    'calc/unit-converter',
    'business/loan-calculator',
    'business/profit-margin-calculator',
    'calc/timestamp-converter',
  ],
  howItWorks: [
    'Pick the question you are asking. The two inputs are relabelled to match it.',
    'The result is calculated as you type and shown alongside the formula with your values substituted in.',
    'Inputs are kept in the page address, so a calculation can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'What is the difference between percentage change and percentage points?',
      a: 'Percentage change is relative: going from 10% to 15% is a 50% increase. Percentage points are absolute: the same move is 5 percentage points. This calculator reports relative change.',
    },
    {
      q: 'Why can a percentage change not be calculated from zero?',
      a: 'Change is measured relative to the starting value, and dividing by zero is undefined. Any move away from zero is infinitely large in relative terms.',
    },
    {
      q: 'If something rises 20% and then falls 20%, is it back where it started?',
      a: 'No. The fall is taken from the higher value: 100 rises to 120, and 20% of 120 is 24, leaving 96.',
    },
  ],
});
