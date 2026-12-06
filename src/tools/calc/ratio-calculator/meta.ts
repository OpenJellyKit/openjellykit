import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ratio-calculator',
  category: 'calc',
  title: 'Ratio Calculator',
  description:
    'Simplify a ratio to its lowest whole-number terms, or solve A : B = C : D for whichever term is missing.',
  intro:
    'Simplify turns a ratio such as 1920 : 1080 into its simplest form, 16 : 9, and also shows it as 1 : n, as n : 1 and as each side’s share of the total. Decimals work too: 1.5 : 2.25 becomes 2 : 3.\n\nSolve finds the missing term of a proportion. Choose which of A, B, C or D is unknown, enter the other three, and see the answer with the working. Scaling a recipe, resizing an image to the same shape or splitting a cost in proportion are all this calculation.',
  keywords: [
    'simplify ratio',
    'proportion',
    'missing value',
    'cross multiply',
    'lowest terms',
    'scale recipe',
    'aspect ratio',
    'a:b',
    'rule of three',
  ],
  related: [
    'calc/proportion-calculator',
    'calc/aspect-ratio-calculator',
    'calc/percentage-calculator',
    'calc/fraction-calculator',
    'calc/gcd-lcm-calculator',
  ],
  howItWorks: [
    'Each number is read exactly as typed, so 0.1 is one tenth rather than the nearest binary fraction. Both sides are scaled to whole numbers and divided by their greatest common divisor.',
    'A proportion A : B = C : D holds when A × D = B × C. To find D, multiply B by C and divide by A; each other position is found by the same cross-multiplication.',
    'A result that does not end within ten decimal places is shown rounded, together with its exact fraction.',
  ],
  faq: [
    {
      q: 'How do I scale a recipe with this?',
      a: 'Use Solve. If 250 g of flour serves 4, enter A = 4, B = 250 and C = 6 to find D, the flour for 6 people: 375 g.',
    },
    {
      q: 'Can a ratio have more than two parts?',
      a: 'Not in this calculator. It simplifies two-part ratios and solves two-part proportions. For a three-part ratio, simplify the parts in pairs.',
    },
    {
      q: 'What numbers can I enter?',
      a: 'Numbers with up to 15 digits before the decimal point and 10 after it. Ratios to simplify need both terms above zero; a proportion may use negative numbers but not a zero that would have to be divided by.',
    },
  ],
});
