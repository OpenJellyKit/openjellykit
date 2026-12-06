import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'roman-numeral-converter',
  category: 'calc',
  title: 'Roman Numeral Converter',
  description:
    'Turn numbers from 1 to 3999 into Roman numerals, or read a numeral back as a number and check how it is written.',
  intro:
    'Type a number to get its Roman numeral, or type a numeral to get its value: the tool works out which you meant. Each result is broken down into its parts, so MCMXCIV is shown as 1000 + 900 + 90 + 4.\n\nNumerals that are not written the standard way, such as IIII on a clock face or IM for 999, are still read by the usual rule, and the tool tells you the standard spelling. Letters can be in either case, and the Unicode numeral characters such as Ⅻ are understood.',
  keywords: [
    'roman numerals',
    'numerals to numbers',
    'number to roman',
    'year in roman numerals',
    'mcmxciv',
    'tattoo date',
    'latin numbers',
    'validate numeral',
  ],
  related: [
    'calc/number-to-words',
    'calc/number-base-converter',
    'calc/timestamp-converter',
    'calc/unit-converter',
  ],
  howItWorks: [
    'A number is written greedily from the largest value down, using M, D, C, L, X, V and I and the six subtractive pairs CM, CD, XC, XL, IX and IV.',
    'A numeral is read letter by letter: a letter is subtracted when a larger one follows it and added otherwise. The result is then compared with the standard spelling of the same value.',
  ],
  faq: [
    {
      q: 'Why does it stop at 3999?',
      a: 'The standard letters can write at most MMMCMXCIX. Larger Roman numbers were written with a bar over a letter to multiply it by 1,000, and there is no agreed plain-text form for that, so the tool does not guess.',
    },
    {
      q: 'Is IIII wrong?',
      a: 'It is not the standard form, which is IV, but it has a long history on clock faces. The tool reads it as 4 and points out the standard spelling rather than refusing it.',
    },
    {
      q: 'Is there a Roman numeral for zero?',
      a: 'No. The Roman system had no symbol for zero, so the smallest numeral is I. Zero and negative numbers are refused with a message.',
    },
  ],
});
