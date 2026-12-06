import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'scientific-notation',
  category: 'calc',
  title: 'Scientific Notation Converter',
  description:
    'Convert numbers to and from scientific, E and engineering notation, SI prefixes and plain decimals, keeping every significant digit.',
  intro:
    'Enter a number in any common form: a plain decimal such as 0.000045, E notation such as 4.5e-5, or a power of ten such as 4.5 × 10^-5 (superscripts like 10⁻⁵ work too). You get it back in scientific notation, E notation, engineering notation with its exponent a multiple of three, with an SI prefix such as µ or k, and as a plain decimal.\n\nThe digits are handled as text, never as binary floating point, so nothing is rounded unless you ask: choose Round to keep a set number of significant figures. Trailing zeros you type after a decimal point are kept as significant, and very large or small powers of ten, up to 10^10000, are fine.',
  keywords: [
    'standard form',
    'e notation',
    'engineering notation',
    'si prefix',
    'powers of ten',
    'exponent',
    'convert to decimal',
    'expanded form',
    'large numbers',
    'small numbers',
  ],
  related: [
    'calc/significant-figures',
    'calc/scientific-calculator',
    'calc/exponent-root-calculator',
    'calc/number-base-converter',
  ],
  howItWorks: [
    'The number is read as its digits and a power of ten. Leading zeros are dropped; trailing zeros after a decimal point are kept, because they show precision.',
    'Scientific notation puts one non-zero digit before the point; engineering notation moves the point so the exponent is a multiple of 3, which matches SI prefixes such as milli, micro, kilo and mega.',
    'Rounding, when chosen, keeps the requested number of significant figures and rounds exactly half away from zero.',
    'Inputs are kept in the page address, so a conversion can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'What is the difference between scientific and engineering notation?',
      a: 'Scientific notation always has one digit before the point, as in 4.5 × 10⁻⁵. Engineering notation uses exponents that are multiples of 3, as in 45 × 10⁻⁶, so the number reads directly as 45 micro-units.',
    },
    {
      q: 'What does 4.5e-5 mean?',
      a: 'It is E notation, used by calculators and programming languages: the number after e is the power of ten. 4.5e-5 is 4.5 × 10⁻⁵, or 0.000045.',
    },
    {
      q: 'Why did 1200 become 1.2 × 10³ and not 1.200 × 10³?',
      a: 'Trailing zeros of a whole number written without a decimal point may be placeholders, so they are not kept. Type 1200. or choose Round with 4 significant figures to keep them.',
    },
    {
      q: 'How large can the numbers be?',
      a: 'Up to 200 characters, with powers of ten from 10⁻¹⁰⁰⁰⁰ to 10¹⁰⁰⁰⁰. Plain decimals longer than 1,000 characters are not written out.',
    },
  ],
  limits: { maxTextBytes: 1024 },
});
