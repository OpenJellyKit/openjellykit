import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'area-converter',
  category: 'calc',
  title: 'Area Converter',
  description:
    'Convert an area between square centimetres, square metres, hectares, acres, square feet and square miles.',
  intro:
    'Type an area and pick its unit to see it in every other unit at once: square centimetres, metres and kilometres, hectares, square inches, feet and yards, acres and square miles.\n\nUse it for floor plans quoted in square feet, land sold by the acre or the hectare, or map areas in square miles. The imperial units come from the international yard, so an acre is exactly 4,046.8564224 m².',
  keywords: [
    'square feet to square metres',
    'sq ft',
    'acres to hectares',
    'hectares to acres',
    'land area',
    'floor area',
    'm2',
    'ft2',
  ],
  related: ['calc/length-converter', 'calc/volume-converter', 'calc/unit-converter'],
  faq: [
    {
      q: 'How big is a hectare compared with an acre?',
      a: 'A hectare is 10,000 m², the area of a square 100 metres on a side. An acre is about 4,047 m², so one hectare is roughly 2.47 acres.',
    },
    {
      q: 'Why is a square metre not 3.28 square feet?',
      a: 'Area scales with the square of length. A metre is 3.2808 feet, so a square metre is 3.2808 × 3.2808, or about 10.764 square feet.',
    },
    {
      q: 'Are square millimetres included?',
      a: 'The smallest unit offered is the square centimetre. One square centimetre is 100 mm², so multiply that figure by 100 for square millimetres.',
    },
  ],
  preset: { of: 'calc/unit-converter', values: { kind: 'area' } },
});
