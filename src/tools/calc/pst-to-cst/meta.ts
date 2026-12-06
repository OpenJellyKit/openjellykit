import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pst-to-cst',
  category: 'calc',
  title: 'PST to CST Time Converter',
  description:
    'Convert a Pacific Time date and time to Central Time, with daylight saving applied on each side for that date and the gap shown in hours.',
  intro:
    'Enter a date and a time as read on a Pacific Time clock (America/Los_Angeles) and see the same moment on a Central Time clock (America/Chicago). Each side shows its UTC offset and whether daylight saving time applies on that date, and the Central side shows its difference from the Pacific one in hours. Press Now to start from the current time.\n\nCentral Time is two hours ahead of Pacific Time almost all year, because both zones change their clocks on the same Sundays. Each changes at 2:00 a.m. on its own clock, though, so in the two hours between the switches the gap is three hours in March and one hour in November. The converter handles those hours too, and a meeting planner below lists every hour of the day on both clocks.',
  keywords: [
    'pacific to central',
    'pst to cdt',
    'pdt to cdt',
    'california to texas time',
    'la to chicago time',
    'west coast to central',
    'pt to ct',
  ],
  faq: [
    {
      q: 'How many hours ahead of Pacific Time is Central Time?',
      a: 'Two hours, all year except a few hours on the nights the clocks change. Both zones use the same US daylight saving dates, so PST lines up with CST and PDT with CDT.',
    },
    {
      q: 'Why does the converter show a three-hour gap on one night in March?',
      a: 'Central Time springs forward at 2:00 a.m. Central, two hours before Pacific Time does at 2:00 a.m. Pacific. Between those two moments Chicago is already on CDT while Los Angeles is still on PST, so the gap is three hours. In November the same timing makes it one hour.',
    },
    {
      q: 'What happens if I enter a time the clocks skip?',
      a: 'On the March change, 2:00 to 2:59 a.m. does not happen in Los Angeles. The converter says so and uses the nearest real time. For a time that happens twice in November, it uses the first and tells you.',
    },
  ],
  preset: {
    of: 'calc/time-zone-converter',
    values: { from: 'America/Los_Angeles', to1: 'America/Chicago', to2: 'none' },
  },
});
