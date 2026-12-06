import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'volume-converter',
  category: 'calc',
  title: 'Volume Converter',
  description:
    'Convert litres, millilitres and cubic metres to US and imperial pints, gallons, fluid ounces, cups and spoons.',
  intro:
    'Enter an amount and its unit to see it in metric units and in both the US and the imperial (UK) systems. US cups, teaspoons and tablespoons sit next to US and imperial fluid ounces, pints and gallons, each labelled with the system it belongs to.\n\nThe distinction matters: an imperial pint is about 20% larger than a US pint, so a British recipe or fuel figure read with US units comes out wrong.',
  keywords: [
    'litres to gallons',
    'ml to cups',
    'cups to ml',
    'fluid ounces',
    'pints',
    'imperial gallon',
    'us gallon',
    'tablespoons',
    'teaspoons',
    'cooking measurements',
    'liquid',
  ],
  related: ['calc/weight-converter', 'calc/area-converter', 'calc/unit-converter'],
  faq: [
    {
      q: 'Why are there two kinds of pint and gallon?',
      a: 'The US kept the old wine gallon of 3.785411784 litres, while the UK defined the imperial gallon, now exactly 4.54609 litres. Pints and fluid ounces differ in the same way, so each is listed separately.',
    },
    {
      q: 'What size is a cup?',
      a: 'The cup listed is the US customary cup of 236.5882365 mL. Many recipes outside the US use a 250 mL metric cup instead; read that one from the millilitre figure. A separate UK cup is not listed.',
    },
    {
      q: 'Can I convert a volume to a weight?',
      a: 'Not here. Turning volume into weight needs the density of the ingredient, which differs for flour, sugar and water. This tool converts volume to volume only.',
    },
  ],
  preset: { of: 'calc/unit-converter', values: { kind: 'volume' } },
});
