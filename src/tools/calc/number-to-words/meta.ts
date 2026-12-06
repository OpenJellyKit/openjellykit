import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'number-to-words',
  category: 'calc',
  title: 'Number to Words Converter',
  description:
    'Spell out a whole number or decimal in English words, as a cardinal or an ordinal, in American or British style.',
  intro:
    'Type a number with digits and read it back in English words: 1234 becomes "one thousand two hundred thirty-four", and with the ordinal form 23 becomes "twenty-third". British style adds "and" where it is spoken, as in "one hundred and five".\n\nWhole numbers are handled exactly, however many digits they have, up to the decillions (36 digits). Decimals are read digit by digit after "point". Choose lower, sentence or upper case for the result, then copy it.',
  keywords: [
    'spell out numbers',
    'numbers in words',
    'write numbers in english',
    'cardinal',
    'ordinal numbers',
    'cheque writing',
    'check writing',
    'number speller',
    'digits to text',
  ],
  related: [
    'calc/roman-numeral-converter',
    'calc/number-base-converter',
    'calc/unit-converter',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'The digits are split into groups of three from the right. Each group is spelled as hundreds, tens and units, then followed by its scale word: thousand, million, billion and so on.',
    'The short scale is used, so a billion is a thousand million (10⁹), as in modern English everywhere.',
    'For an ordinal, only the last word changes: twenty-one becomes twenty-first and one hundred becomes one hundredth.',
  ],
  faq: [
    {
      q: 'What is the largest number it can spell?',
      a: 'Whole numbers of up to 36 digits, which reaches nine hundred ninety-nine decillion and beyond. Up to 100 decimal places can follow. Larger inputs are refused with a message.',
    },
    {
      q: 'Can I use it to write an amount on a cheque?',
      a: 'It spells the number, which is the hard part. It does not add currency words such as dollars and cents, so for 125.50 you would write "one hundred twenty-five and 50/100" yourself.',
    },
    {
      q: 'Why does British style add “and”?',
      a: 'In British English "and" is spoken before the tens and units: one hundred and five, two thousand and ten. American usage usually leaves it out. Pick whichever your reader expects.',
    },
    {
      q: 'Does it accept numbers written with commas?',
      a: 'Yes. Commas, spaces and underscores used to group digits are ignored. Scientific notation such as 1e6 is not accepted; write the digits out.',
    },
  ],
});
