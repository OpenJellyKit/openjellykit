import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'significant-figures',
  category: 'calc',
  title: 'Significant Figures Calculator',
  description:
    'Count the significant figures in a number, see which digits count, and round it to any number of significant figures.',
  intro:
    'Type a number exactly as it was written, trailing zeros and all, and the calculator counts its significant figures and highlights the digits that count. Leading zeros never do; zeros after a decimal point always do; and the trailing zeros of a whole number such as 1200 are flagged as ambiguous, with the range of possible counts.\n\nChoose a number of significant figures to round to and you get the result as a decimal, in scientific notation and in E notation, with zeros added where the precision calls for them. Rounding is done on the exact decimal digits, so 1.005 to three figures is 1.01, as on paper.',
  keywords: [
    'sig figs',
    'sig fig counter',
    'round to significant figures',
    'significant digits',
    'precision',
    'trailing zeros',
    'leading zeros',
    'chemistry',
    'physics',
    'measurement',
  ],
  related: [
    'calc/scientific-notation',
    'calc/rounding-calculator',
    'calc/scientific-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'Digits from the first non-zero digit onwards are significant. Zeros before it only place the decimal point.',
    'A decimal point makes trailing zeros significant: 2.50 has three significant figures. Without one, as in 2500, the trailing zeros might be placeholders, so the count is given as a range.',
    'Rounding drops digits from the right and looks at what was dropped. Exactly half rounds up, away from zero, or to the even digit if you choose; the digits are never converted to binary first.',
    'Inputs are kept in the page address, so a result can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'How many significant figures does 1200 have?',
      a: 'It is ambiguous: between 2 and 4. The trailing zeros may be measured or only placeholders. Write 1200. (with a point) for 4, or use scientific notation such as 1.20 × 10³ for 3.',
    },
    {
      q: 'Do zeros in the middle count?',
      a: 'Yes. Zeros between non-zero digits are always significant, so 1002 has four significant figures and 0.0305 has three.',
    },
    {
      q: 'What is rounding half to even?',
      a: 'When the dropped part is exactly half, the last kept digit is rounded to the nearest even digit, so 2.5 becomes 2 and 3.5 becomes 4. Some laboratory standards use it because it does not drift upwards.',
    },
    {
      q: 'Can I enter scientific notation?',
      a: 'Yes. 6.02e23, 6.02E23, 6.02 × 10^23 and 6.02 × 10²³ all work, and the significant figures are those of the number before the power of ten.',
    },
  ],
  limits: { maxTextBytes: 1024 },
});
