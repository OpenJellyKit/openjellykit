import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'length-converter',
  category: 'calc',
  title: 'Length Converter',
  description:
    'Turn a distance in metres, feet, inches, miles or nautical miles into every other length unit at once.',
  intro:
    'Type a distance and choose the unit it is measured in. Millimetres, centimetres, metres, kilometres, inches, feet, yards, statute miles and nautical miles all appear together, so a height in feet, a running distance in miles or a chart distance in nautical miles can be read in any system without picking a target first.\n\nEvery figure comes from the international definitions: an inch is exactly 25.4 mm, a mile 1,609.344 m and a nautical mile 1,852 m.',
  keywords: [
    'feet to metres',
    'inches to cm',
    'miles to km',
    'km to miles',
    'nautical miles',
    'yards to metres',
    'mm to inches',
    'distance',
    'height',
  ],
  related: ['calc/area-converter', 'calc/speed-converter', 'calc/unit-converter'],
  faq: [
    {
      q: 'How is a nautical mile different from an ordinary mile?',
      a: 'A nautical mile is 1,852 metres, based on one minute of latitude, and is used at sea and in aviation. A statute mile is 1,609.344 metres, so a nautical mile is about 15% longer.',
    },
    {
      q: 'How do I convert a height such as 5 ft 10 in?',
      a: 'Enter it in one unit: 5 ft 10 in is 70 inches. Choose inches and type 70 to read the height in centimetres and metres.',
    },
    {
      q: 'How precise are the results?',
      a: 'Results are shown to ten significant figures. The factors themselves are exact by definition, so the only rounding is in the display.',
    },
  ],
  preset: { of: 'calc/unit-converter', values: { kind: 'length', length: 'm' } },
});
