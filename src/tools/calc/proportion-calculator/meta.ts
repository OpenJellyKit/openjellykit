import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'proportion-calculator',
  category: 'calc',
  title: 'Proportion Calculator',
  description:
    'Solve A / B = C / D for whichever term is missing, with the cross-multiplication worked out step by step.',
  intro:
    'When two ratios are equal and one number is missing, this tool finds it. Choose which of the four terms is unknown, enter the other three, and the answer appears with each step: the proportion set up, the cross-multiplication, the division, and a check that both ratios really match.\n\nIt suits recipe scaling, map scales, unit prices and the classic "if 3 cost 4, what do 9 cost?" questions. The numbers you type are used exactly as written, so 0.1 / 0.3 = 1 / D gives exactly 3, not 2.9999999.',
  keywords: [
    'solve for x',
    'cross multiplication',
    'missing value',
    'equal ratios',
    'rule of three',
    'scale recipe',
    'direct proportion',
    'fraction equation',
  ],
  related: [
    'calc/ratio-calculator',
    'calc/fraction-calculator',
    'calc/percentage-calculator',
    'calc/aspect-ratio-calculator',
  ],
  howItWorks: [
    'The proportion A / B = C / D is cross-multiplied into A × D = B × C, which has the unknown on one side only.',
    'Dividing both sides by the number next to the unknown leaves the answer. The arithmetic uses exact fractions, then shows the result as a decimal.',
    'An answer that never ends, such as 7/3, is rounded to 10 decimal places and the exact fraction is shown beside it.',
    'Inputs are kept in the page address, so a calculation can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'What is the difference between this and a ratio calculator?',
      a: 'A ratio calculator simplifies or scales a single ratio. This tool solves an equation between two ratios, and lets the missing number be in any of the four positions.',
    },
    {
      q: 'Why do I get "no single answer"?',
      a: 'When the known terms make both sides zero whatever the unknown is, for example 0 / 5 = 0 / D, every value works. When the answer would put zero in a denominator, no value works, and the tool says so instead.',
    },
    {
      q: 'Does it handle inverse proportion?',
      a: 'No. This solves direct proportion, where the two ratios are equal. For an inverse relationship, such as more workers taking less time, multiply instead: A × B = C × D.',
    },
  ],
});
