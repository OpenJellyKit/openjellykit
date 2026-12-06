import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'speed-distance-time',
  category: 'calc',
  title: 'Speed Distance Time Calculator',
  description:
    'Work out speed, distance or travel time from the other two, mixing units such as miles, kilometres, knots and hours freely.',
  intro:
    'Choose which of the three you want, enter the other two, and the answer appears as you type. Each value has its own unit, so you can give a distance in miles and a speed in kilometres per hour, or a time as 1:45:00, and still get a correct answer in whatever unit you pick for the result.\n\nUse it for journey planning, homework on the speed triangle, sailing passages in knots and nautical miles, or checking how long a delivery run takes. The answer is also shown in every other unit, and the time as hours, minutes and seconds.',
  keywords: [
    'speed calculator',
    'distance calculator',
    'travel time calculator',
    'journey time',
    'average speed',
    'how long will it take',
    'how far',
    'speed triangle',
    'dst formula',
    'knots',
    'mph',
    'km/h',
  ],
  related: [
    'calc/speed-converter',
    'calc/running-pace-calculator',
    'calc/fuel-cost-calculator',
    'calc/length-converter',
    'calc/time-calculator',
  ],
  howItWorks: [
    'Every input is converted to metres, seconds or metres per second using exact definitions: a mile is 1,609.344 m, a nautical mile 1,852 m, a foot 0.3048 m.',
    'The missing value comes from distance = speed × time, rearranged as speed = distance ÷ time or time = distance ÷ speed.',
    'The result is converted back to the units you chose and shown to about five significant figures, with times also written as h:mm:ss rounded to the nearest second.',
  ],
  faq: [
    {
      q: 'How do I enter the time?',
      a: 'Type it as h:mm:ss or m:ss, for example 1:45:00 or 12:30, or as a plain number such as 1.5 in the unit chosen under Time unit. A clock time can be up to 10,000 hours.',
    },
    {
      q: 'Does it give average speed or speed at a moment?',
      a: 'Average speed: the distance divided by the whole time taken. It assumes a constant speed when working out distance or time, so stops and slow stretches are not modelled.',
    },
    {
      q: 'What is a knot?',
      a: 'One nautical mile per hour, exactly 1.852 km/h. Pair knots with nautical miles for sea and air navigation, and the time comes out directly in hours.',
    },
    {
      q: 'What are the limits?',
      a: 'Speeds and distances up to 1,000,000,000 in their unit, and times up to 10 billion seconds, about 317 years. Values must be greater than zero.',
    },
  ],
});
