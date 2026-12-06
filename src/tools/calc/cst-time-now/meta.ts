import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'cst-time-now',
  category: 'calc',
  title: 'Current Central Time (CST/CDT)',
  description:
    'See the current time in the US Central zone to the second, whether CST or CDT is in force, its UTC offset and how far it is from your own clock.',
  intro:
    'This page opens a clock set to America/Chicago, the zone that keeps US Central Time. It shows the time there to the second with the date, whether CST or CDT is in force, the offset from UTC and how many hours Central Time is ahead of or behind the clock on your device, with your own time beside it.\n\nUnder the current US rule, Central Time springs forward to CDT (UTC−5) at 2:00 a.m. on the second Sunday in March and falls back to CST (UTC−6) at 2:00 a.m. on the first Sunday in November. The clock gives the date of the next switch from the time-zone data in your browser, so it follows the rule your browser knows rather than a table written into this page.',
  keywords: [
    'central standard time',
    'central daylight time',
    'chicago time',
    'time in chicago',
    'cst time zone',
    'central time zone',
    'what time is it in texas',
    'cdt time now',
  ],
  faq: [
    {
      q: 'Is Central Time on CST or CDT right now?',
      a: 'The clock names whichever is in force at this moment, for example CDT (Central Daylight Time). CDT, five hours behind UTC, runs from March to November; CST, six hours behind, covers the rest of the year.',
    },
    {
      q: 'When do the clocks change in the Central zone?',
      a: 'At 2:00 a.m. local time on the second Sunday in March, when they go forward to 3:00, and at 2:00 a.m. on the first Sunday in November, when they go back to 1:00. The date and time of the next change are shown under the clock.',
    },
    {
      q: 'Does everywhere on Central Time switch to daylight time?',
      a: 'Not quite. Most of Saskatchewan, in Canada, keeps Central Standard Time all year. To compare the two, choose Regina (America) in the list above the clocks and press Add.',
    },
    {
      q: 'How far is Central Time from my time?',
      a: 'The clock shows the difference from your device in hours, for example −1 h when Central Time is an hour behind you. It follows both sides through their own clock changes, so it is right on the days they switch.',
    },
  ],
  preset: { of: 'calc/world-clock', values: { zones: 'America/Chicago' } },
});
