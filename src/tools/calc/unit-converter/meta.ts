import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'unit-converter',
  category: 'calc',
  title: 'Unit Converter',
  description:
    'Convert length, weight, temperature, volume, area, speed, time and data sizes in one place, using the exact defined conversion factors.',
  intro:
    'Enter a value, pick the unit it is in, and see it converted to every other unit of the same kind at once. There is no need to choose a target unit first: metric, imperial and US customary results sit side by side, each with a copy button.\n\nConversion factors are the exact legal definitions, such as 1 inch = 25.4 mm and 1 pound = 0.45359237 kg, so results are as precise as the arithmetic allows.',
  keywords: [
    'convert units',
    'metric',
    'imperial',
    'length',
    'weight',
    'mass',
    'temperature',
    'celsius to fahrenheit',
    'kg to lbs',
    'cm to inches',
    'miles to km',
    'volume',
    'area',
    'speed',
    'bytes',
  ],
  related: [
    'calc/percentage-calculator',
    'calc/timestamp-converter',
    'business/loan-calculator',
    'design/color-converter',
  ],
  howItWorks: [
    'Each unit is defined by an exact factor to a base unit for its kind: metres for length, kilograms for mass, litres for volume and so on.',
    'Your value is converted to the base unit and then to every other unit. Temperature uses offset formulas rather than simple factors.',
    'Results are rounded to ten significant figures, which hides floating-point noise without losing meaningful precision.',
  ],
  faq: [
    {
      q: 'Are US and imperial gallons the same?',
      a: 'No. A US gallon is 3.785411784 litres and an imperial (UK) gallon is 4.54609 litres, about 20% more. Both are listed separately, as are US and imperial pints and fluid ounces.',
    },
    {
      q: 'Does a kilobyte have 1000 or 1024 bytes?',
      a: 'Both conventions exist. Here kB, MB and GB are decimal (powers of 1000, as used for storage and network speeds), while KiB, MiB and GiB are binary (powers of 1024, as used for memory).',
    },
    {
      q: 'Can I share a conversion?',
      a: 'Yes. The value and units are stored in the page address, so copying the link reproduces exactly what you see.',
    },
  ],
});
