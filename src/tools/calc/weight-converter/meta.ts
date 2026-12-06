import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'weight-converter',
  category: 'calc',
  title: 'Weight Converter',
  description:
    'Convert a mass between milligrams, grams, kilograms, tonnes, ounces, pounds, stone and short or long tons.',
  intro:
    'Enter a weight and the unit it is in to see the same mass in metric, imperial and US customary units side by side: milligrams up to tonnes, ounces, pounds and stone, and both the US short ton and the UK long ton.\n\nIt is handy for recipes, luggage allowances, body weight given in stone, or shipping figures quoted in a different system. The pound is the international pound of exactly 0.45359237 kg.',
  keywords: [
    'kg to lbs',
    'lbs to kg',
    'stone to kg',
    'grams to ounces',
    'oz to grams',
    'mass',
    'tonnes',
    'short ton',
    'long ton',
    'body weight',
  ],
  related: ['calc/volume-converter', 'calc/length-converter', 'calc/unit-converter'],
  faq: [
    {
      q: 'How many pounds are in a stone?',
      a: 'Fourteen. A stone is 14 pounds, which is exactly 6.35029318 kg. Choose stone as the unit to see a body weight in kilograms and pounds.',
    },
    {
      q: 'What is the difference between a tonne, a short ton and a long ton?',
      a: 'A tonne (metric ton) is 1,000 kg. The US short ton is 2,000 lb, about 907.2 kg, and the UK long ton is 2,240 lb, about 1,016 kg. All three are listed.',
    },
    {
      q: 'Are the ounces here fluid ounces?',
      a: 'No. These are avoirdupois ounces, a unit of mass: 16 to the pound. Fluid ounces measure volume; use the volume converter for those.',
    },
  ],
  preset: { of: 'calc/unit-converter', values: { kind: 'mass' } },
});
