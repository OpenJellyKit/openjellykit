import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pst-time-now',
  category: 'calc',
  title: 'Current Pacific Time (PST/PDT)',
  description:
    'Get the exact current time in the US Pacific zone, whether PST or PDT applies, its offset from UTC and the hours between it and your own clock.',
  intro:
    'Here the board starts with America/Los_Angeles, the zone behind US Pacific Time for California, Washington and most of Oregon and Nevada. The clock gives the time there to the second, the date, the name in force (PST or PDT), its UTC offset and how far ahead of or behind your own device it runs, next to your local time.\n\nPacific Time is UTC−8 as PST and UTC−7 as PDT. By the current US rule it moves to PDT at 2:00 a.m. on the second Sunday in March and back to PST at 2:00 a.m. on the first Sunday in November. Below the clock you see the date of the next switch, taken from the time-zone data in your browser.',
  keywords: [
    'pacific standard time',
    'pacific daylight time',
    'los angeles time',
    'california time',
    'pst time zone',
    'time in seattle',
    'west coast time',
    'pdt now',
  ],
  faq: [
    {
      q: 'Is Pacific Time PST or PDT today?',
      a: 'The card names the one in force as you look. PDT, seven hours behind UTC, applies from the second Sunday in March until the first Sunday in November; PST, eight hours behind, applies the rest of the year.',
    },
    {
      q: 'What time do the clocks change on the West Coast?',
      a: 'At 2:00 a.m. Pacific Time: in March they jump to 3:00, in November they drop back to 1:00. That is three hours after the same change in New York, because each zone switches at 2:00 a.m. on its own clock.',
    },
    {
      q: 'How many hours is Pacific Time behind me?',
      a: 'The card shows it next to the clock, such as −3 h for someone on Eastern Time. It is worked out for the current second, so it stays right while one side has changed its clocks and the other has not.',
    },
  ],
  preset: { of: 'calc/world-clock', values: { zones: 'America/Los_Angeles' } },
});
