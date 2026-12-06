import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'est-time-now',
  category: 'calc',
  title: 'Current Eastern Time (EST/EDT)',
  description:
    'Check the time now in the US Eastern zone, with EST or EDT named as it applies, the UTC offset in force and the gap from the clock on your device.',
  intro:
    'The clock below follows America/New_York, the zone that sets US Eastern Time for most of the East Coast. Beside your own time it shows Eastern Time to the second, the date there, the name of the time being kept (EST or EDT), the current offset from UTC and the difference from your clock.\n\nEastern Time is five hours behind UTC in winter (EST) and four in summer (EDT). Under the current US rule the clocks go forward at 2:00 a.m. on the second Sunday in March and back at 2:00 a.m. on the first Sunday in November. The card shows when the next of those changes falls, worked out by your browser from its own time-zone data.',
  keywords: [
    'eastern standard time',
    'eastern daylight time',
    'new york time',
    'time in new york',
    'est time zone',
    'east coast time',
    'edt now',
    'what time is it eastern',
  ],
  faq: [
    {
      q: 'What is the difference between EST and EDT?',
      a: 'EST, Eastern Standard Time, is UTC−5 and is kept in winter. EDT, Eastern Daylight Time, is UTC−4 and is kept from March to November. The clock shows which one applies right now.',
    },
    {
      q: 'On which dates does Eastern Time change?',
      a: 'The current US rule sets the change for the second Sunday in March (forward one hour) and the first Sunday in November (back one hour), both at 2:00 a.m. local time. The exact date of the coming change appears on the card.',
    },
    {
      q: 'Why does my difference from Eastern Time change during the year?',
      a: 'If you live where the clocks change on other dates, or not at all, the gap shifts by an hour for part of the year. The card works it out for the current second, so it is right even in the weeks when Europe and the US have changed on different dates.',
    },
    {
      q: 'Can I add other cities next to New York?',
      a: 'Yes. Choose a zone from the list and press Add. The board holds up to 24 cities, and the page address remembers them, so you can bookmark it.',
    },
  ],
  preset: { of: 'calc/world-clock', values: { zones: 'America/New_York' } },
});
