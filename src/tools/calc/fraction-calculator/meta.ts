import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'fraction-calculator',
  category: 'calc',
  title: 'Fraction Calculator',
  description:
    'Add, subtract, multiply and divide fractions and mixed numbers, with the answer simplified, as a mixed number and as a decimal.',
  intro:
    'Type two fractions, mixed numbers, whole numbers or decimals, pick an operation, and get the answer in lowest terms, as a mixed number and as a decimal. Repeating decimals are shown with the repeating block in brackets, so 1/6 reads 0.1(6).\n\nThe arithmetic is exact: numerators and denominators are whole numbers of any length rather than floating-point approximations, so 0.1 + 0.2 is exactly 3/10. Each step is written out, from the common denominator to the final simplification.',
  keywords: [
    'add fractions',
    'subtract fractions',
    'multiply fractions',
    'divide fractions',
    'simplify fraction',
    'mixed numbers',
    'common denominator',
    'improper fraction',
    'fraction to decimal',
    'homework',
  ],
  related: [
    'calc/gcd-lcm-calculator',
    'calc/proportion-calculator',
    'calc/ratio-calculator',
    'calc/percentage-calculator',
    'calc/scientific-calculator',
  ],
  howItWorks: [
    'Each entry is read as an exact fraction: 0.75 becomes 3/4 and 1 1/2 becomes 3/2. A minus sign in front of a mixed number applies to all of it.',
    'Adding and subtracting rewrite both fractions over their lowest common denominator; multiplying multiplies across; dividing multiplies by the reciprocal.',
    'The result is reduced by the greatest common factor of its numerator and denominator, then shown as a mixed number and as a decimal.',
    'Inputs are kept in the page address, so a calculation can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'How do I enter a mixed number?',
      a: 'Put a space between the whole part and the fraction: 2 3/4. For a negative mixed number write −2 3/4, which means −(2 + 3/4).',
    },
    {
      q: 'Why does the decimal have digits in brackets?',
      a: 'Those digits repeat forever. 1/7 is 0.(142857). When a repeating block would be longer than 60 digits, the first 60 decimal places are shown followed by an ellipsis.',
    },
    {
      q: 'How large can the numbers be?',
      a: 'Each box takes up to 200 characters. Within that, the arithmetic is exact, with no rounding, however many digits the numerator and denominator have.',
    },
  ],
  limits: { maxTextBytes: 1024 },
});
