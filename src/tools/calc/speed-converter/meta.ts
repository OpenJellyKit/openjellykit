import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'speed-converter',
  category: 'calc',
  title: 'Speed Converter',
  description:
    'Convert a speed between kilometres per hour, miles per hour, metres per second, knots and feet per second.',
  intro:
    'Enter a speed and its unit to read it in km/h, mph, m/s, knots and ft/s together. Road speed limits, wind speeds in knots, running speeds and physics problems in metres per second all convert in one step.\n\nThe factors are exact: a mile per hour is 0.44704 m/s and a knot is one nautical mile, 1,852 m, per hour.',
  keywords: [
    'kmh to mph',
    'mph to kmh',
    'knots',
    'meters per second',
    'm/s',
    'ft/s',
    'velocity',
    'wind speed',
    'speed limit',
  ],
  related: ['calc/length-converter', 'calc/unit-converter', 'calc/timestamp-converter'],
  faq: [
    {
      q: 'How do I turn km/h into m/s?',
      a: 'Divide by 3.6, because a kilometre is 1,000 metres and an hour is 3,600 seconds. So 90 km/h is 25 m/s. Multiply by 3.6 to go back.',
    },
    {
      q: 'What is a knot?',
      a: 'One nautical mile per hour, used at sea and in aviation. It is 1.852 km/h, or about 1.151 mph.',
    },
    {
      q: 'Can I convert a pace such as minutes per mile?',
      a: 'Not directly: pace is time per distance, the inverse of speed. Work out the speed first (a 6-minute mile is 10 mph), then convert that.',
    },
  ],
  preset: { of: 'calc/unit-converter', values: { kind: 'speed' } },
});
