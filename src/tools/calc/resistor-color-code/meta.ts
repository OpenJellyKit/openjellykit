import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'resistor-color-code',
  category: 'calc',
  title: 'Resistor Color Code Calculator',
  description:
    'Read the value, tolerance and temperature coefficient from 4, 5 and 6 band resistors, or find the bands for any value.',
  intro:
    'Pick the colors you see on a resistor, band by band, to get its resistance, tolerance and the range its true value can fall in. Six-band resistors also show their temperature coefficient and how many ohms that means per degree.\n\nIt works the other way too: type a value such as 4.7k, 4k7 or 0R47 to get the bands that mark it, with a drawing of the resistor. Each result says whether the value is a standard E6 to E96 preferred number, which helps catch a resistor read from the wrong end.',
  keywords: [
    'resistor bands',
    'resistor colour code',
    'band color chart',
    'ohm value from colors',
    '4 band resistor',
    '5 band resistor',
    '6 band resistor',
    'tolerance',
    'e12 e24 values',
    'electronics',
  ],
  related: [
    'calc/ohms-law',
    'calc/electricity-cost-calculator',
    'calc/scientific-calculator',
    'calc/unit-converter',
  ],
  howItWorks: [
    'On a 4-band resistor the first two bands are digits and the third multiplies them by a power of ten; the fourth is the tolerance. Five- and six-band resistors have a third digit, and the sixth band gives the temperature coefficient.',
    'Colors follow IEC 60062:2016: black 0, brown 1, red 2, orange 3, yellow 4, green 5, blue 6, violet 7, grey 8, white 9; a gold multiplier divides by 10 and silver by 100.',
    'Values are kept as exact digits and a power of ten, so 4k7 and 4.7k both become yellow, violet, red with no rounding.',
  ],
  faq: [
    {
      q: 'Which end do I start reading from?',
      a: 'Start from the end where the bands sit closest to the edge; the tolerance band is usually set apart by a wider gap. A gold or silver band is almost never first. If the value is not a standard E-series number, try reading it from the other end.',
    },
    {
      q: 'Why does grey tolerance show ±0.01%?',
      a: 'That is the value in the 2016 edition of IEC 60062. Older charts give grey as ±0.05%, and orange and yellow tolerance bands are rare. Check the maker’s datasheet for precision parts.',
    },
    {
      q: 'What values can be shown with bands?',
      a: 'Four bands show two significant digits, five and six bands show three. The multiplier runs from 0.01 to 1,000,000,000, so values go from 0.1 Ω to 99 GΩ with four bands and from 1 Ω to 999 GΩ with five or six.',
    },
    {
      q: 'What is a resistor with a single black band?',
      a: 'A zero-ohm link: a wire in a resistor’s body, used so a machine can place it like any other part. It has no value or tolerance to read.',
    },
  ],
});
