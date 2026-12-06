import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'world-clock',
  category: 'calc',
  title: 'World Clock',
  description:
    'Live clocks for the cities you choose, with each one’s date, UTC offset, difference from you and whether it is day or night.',
  intro:
    'Build a board of clocks for the places you work with or care about. Your own time is always first; each city you add shows its local time to the second, its date, its offset from UTC, how far ahead or behind you it is and a day or night marker. It also names the time kept there, such as CST or CDT, and says when its clocks next change between standard and daylight saving time.\n\nThe list of cities is kept in the page address, so you can bookmark your board or send it to a colleague. Up to 24 cities fit on one board.',
  keywords: [
    'current time',
    'time in',
    'what time is it',
    'time zones',
    'international clock',
    'utc offset',
    'local time',
    'city time',
    'time difference',
    'timezone clock',
  ],
  related: [
    'calc/time-zone-converter',
    'calc/event-countdown',
    'calc/timestamp-converter',
    'calc/stopwatch',
  ],
  howItWorks: [
    'Times come from your device clock and the time zone rules built into your browser, including daylight saving changes.',
    'The clocks update together on every whole second. Nothing is fetched from a server.',
    'Zone names and the date of the next clock change come from the same browser data, not from a fixed table, so a zone that drops or adopts daylight saving is shown as your browser knows it.',
    'The day or night marker follows local clock time: daytime is 06:00 to 18:00. It does not calculate actual sunrise and sunset.',
  ],
  faq: [
    {
      q: 'Why is a city missing from the list?',
      a: 'Zones are named after one major city each, such as America/Chicago for most of US Central time. Pick the city that keeps the same clocks as the place you want.',
    },
    {
      q: 'How accurate are the clocks?',
      a: 'As accurate as your device clock, which is normally synchronised automatically to within a fraction of a second.',
    },
    {
      q: 'Is the day or night marker based on sunrise?',
      a: 'No. It is a simple guide from the local hour, so near the poles or around the solstices it can differ from the real daylight.',
    },
    {
      q: 'Why do some clocks show a long name instead of an abbreviation such as CST?',
      a: 'Short names come from your browser, which has them for some zones only and offers an offset such as GMT+9 for the rest. Rather than repeat the offset, the clock shows the long name, such as Japan Standard Time, or says in words which time is kept.',
    },
  ],
  limits: { maxTextBytes: 4096 },
});
