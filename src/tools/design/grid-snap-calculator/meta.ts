import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'grid-snap-calculator',
  category: 'design',
  title: 'Grid Snap Calculator',
  description:
    'Round any size to an 8-point grid, or a grid step of your own, and see the grid values around it, for one size or a pasted list.',
  intro:
    'Spacing and sizes on an 8-point grid are multiples of 8: 8, 16, 24, 32 and so on. Enter a size from a mock-up or a measurement and this calculator gives the nearest grid value, the one below and the one above, plus a short table of the grid values around it and how far each is from your size.\n\nUse a 4-point grid for finer steps, or any step you like, including fractions. Paste a list of sizes to snap them all at once.',
  keywords: [
    '8 point grid',
    '8pt grid',
    '4pt grid',
    'baseline grid',
    'round to multiple',
    'spacing system',
    'nearest multiple',
    'ui spacing',
  ],
  related: [
    'design/spacing-scale-generator',
    'design/px-rem-em-converter',
    'design/type-scale-generator',
    'design/golden-ratio-calculator',
  ],
  howItWorks: [
    'The size is divided by the grid step. Rounding that quotient down and up gives the grid lines on either side.',
    'The nearest line is whichever is closer. A size exactly halfway between two lines rounds up, and the result says so.',
    'Values are rounded to six decimal places so that fractional steps such as 0.1 do not show floating-point noise.',
  ],
  faq: [
    {
      q: 'Why use an 8-point grid?',
      a: 'Eight divides evenly into the common screen densities (1×, 1.5×, 2×, 3×), is large enough to make differences visible, and gives a small set of values that keeps a layout consistent.',
    },
    {
      q: 'Should text sizes snap to the grid too?',
      a: 'Font sizes usually do not, but line heights often do, so that lines of text sit on the same rhythm as the spacing. Snap the line height, not the font size.',
    },
    {
      q: 'How many sizes can I snap at once?',
      a: 'Up to 500 in the list. The single size above the list is snapped as well, with the grid values around it.',
    },
  ],
});
