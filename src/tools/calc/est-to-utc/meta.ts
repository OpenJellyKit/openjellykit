import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'est-to-utc',
  category: 'calc',
  title: 'Eastern Time to UTC Converter',
  description:
    'Turn an Eastern Time date and time into Coordinated Universal Time, adding five hours under EST or four under EDT, as the date you enter requires.',
  intro:
    'Type a date and a time as shown on a clock in New York (America/New_York) to get the same instant in UTC, the reference used for servers, logs, flight plans and radio schedules. The result gives the offset in force on that date, marks daylight saving time when it applies and shows the difference in hours. Press Now to fill in the current Eastern time.\n\nEastern Time is UTC−5 in winter (EST) and UTC−4 from the second Sunday in March to the first Sunday in November (EDT), so a time in Eastern Time becomes UTC by adding five or four hours. The converter applies the right one for the date you enter, including on the night of the change itself.',
  keywords: [
    'est to utc',
    'edt to utc',
    'eastern to gmt',
    'new york time to utc',
    'et to utc',
    'convert eastern time',
    'utc from est',
    'zulu time',
  ],
  faq: [
    {
      q: 'How do I convert Eastern Time to UTC by hand?',
      a: 'Add five hours to a time in EST, or four hours to a time in EDT. If the result passes midnight, the UTC date is the next day: 9:00 p.m. EST on 1 January is 02:00 UTC on 2 January.',
    },
    {
      q: 'Is UTC the same as GMT?',
      a: 'For everyday times, yes: both are the time at zero degrees longitude with no daylight saving. UTC is the precise atomic standard; GMT is the older name, and it is also the winter time of the United Kingdom.',
    },
    {
      q: 'Which offset applies on the day the clocks change?',
      a: 'The converter reads the date and time you enter. In March it uses UTC−5 before 2:00 a.m. and UTC−4 after. In November the hour from 1:00 to 1:59 a.m. happens twice; the converter uses the first, still on EDT, and says so.',
    },
  ],
  preset: {
    of: 'calc/time-zone-converter',
    values: { from: 'America/New_York', to1: 'UTC', to2: 'none' },
  },
});
