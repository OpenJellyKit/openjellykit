import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'number-base-converter',
  category: 'calc',
  title: 'Number Base Converter',
  description:
    'Convert whole numbers of any size between binary, octal, decimal, hexadecimal and any base from 2 to 36.',
  intro:
    'Type a whole number, say which base it is written in, and see it in binary, octal, decimal and hexadecimal at once, plus one more base of your choice up to 36. Prefixes such as 0x, 0b and 0o are understood, and spaces or underscores used to group digits are ignored.\n\nNumbers are handled as exact big integers, so a 128-bit hash, a 256-bit key or a 1,000-digit number converts without losing a digit. Negative numbers keep their minus sign. Inputs of up to 20,000 digits are accepted.',
  keywords: [
    'binary to decimal',
    'decimal to binary',
    'hex to decimal',
    'decimal to hex',
    'octal',
    'radix',
    'base 36',
    'bigint',
    'binary converter',
    'hex converter',
  ],
  related: [
    'calc/roman-numeral-converter',
    'calc/data-size-converter',
    'calc/number-to-words',
    'calc/unit-converter',
  ],
  howItWorks: [
    'The digits are checked against the base you chose, so a 2 in a binary number or a g in a hexadecimal one is reported by name rather than silently skipped.',
    'The number is read into an exact arbitrary-size integer (JavaScript BigInt) and written out again in each base. Nothing is rounded at any size.',
    'Digits above 9 use the letters a to z, so base 16 uses a to f and base 36 uses the whole alphabet. Letters are read in either case.',
  ],
  faq: [
    {
      q: 'Can it convert fractions such as 0.1?',
      a: 'No, only whole numbers. Many fractions that end in one base repeat forever in another (0.1 in decimal is endless in binary), so this tool keeps to integers, where every result is exact.',
    },
    {
      q: 'How are negative numbers shown?',
      a: 'With a minus sign in every base, such as −ff. It does not produce two’s complement bit patterns, which depend on a fixed word size.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Inputs of up to 20,000 digits are accepted, far beyond any 64-bit or 256-bit value. Longer inputs are refused with a message so the page stays responsive.',
    },
  ],
  limits: { maxTextBytes: 64 * 1024 },
});
