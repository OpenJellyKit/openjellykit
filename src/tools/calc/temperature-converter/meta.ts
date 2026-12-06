import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'temperature-converter',
  category: 'calc',
  title: 'Temperature Converter',
  description:
    'Convert a temperature between Celsius, Fahrenheit and Kelvin, with the offsets between scales handled correctly.',
  intro:
    'Type a temperature and choose its scale to read it in Celsius, Fahrenheit and Kelvin together. Oven settings, weather forecasts, fever readings and lab figures all convert the same way.\n\nTemperature scales do not share a zero, so the conversion is not a single multiplication: Fahrenheit is scaled by 9/5 and shifted by 32 degrees, and Kelvin starts at absolute zero. Values below absolute zero are refused with an explanation rather than converted.',
  keywords: [
    'celsius to fahrenheit',
    'fahrenheit to celsius',
    'kelvin',
    'degrees',
    'c to f',
    'f to c',
    'oven temperature',
    'absolute zero',
  ],
  related: ['calc/unit-converter', 'calc/weight-converter', 'calc/volume-converter'],
  faq: [
    {
      q: 'What is the formula from Celsius to Fahrenheit?',
      a: 'Multiply by 9/5 and add 32. So 20 °C is 20 × 1.8 + 32 = 68 °F. Going back, subtract 32 and multiply by 5/9.',
    },
    {
      q: 'Why does the tool refuse some negative numbers?',
      a: 'Nothing can be colder than absolute zero: 0 K, −273.15 °C or −459.67 °F. A value below that is not a real temperature, so the tool says so instead of showing a meaningless result.',
    },
    {
      q: 'Does it convert Rankine?',
      a: 'No. The scales offered are Celsius, Fahrenheit and Kelvin. If you need Rankine, multiply the Kelvin figure by 1.8.',
    },
  ],
  preset: { of: 'calc/unit-converter', values: { kind: 'temperature' } },
});
