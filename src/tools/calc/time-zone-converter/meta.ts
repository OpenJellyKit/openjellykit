import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'time-zone-converter',
  category: 'calc',
  title: 'Time Zone Converter',
  description:
    'Convert a date and time between up to four time zones, with daylight saving handled and an hour-by-hour meeting planner.',
  intro:
    'Pick a date, a time and the zone it is in, then up to three zones to see it in. Each result shows the local date and time, the offset from UTC, the difference from the source zone and whether daylight saving time is in effect there.\n\nBelow the results, a meeting planner lists every hour of the chosen day in the source zone beside the matching local times, and counts how many of the zones are inside working hours, so you can find a slot that suits everyone.',
  keywords: [
    'timezone',
    'convert time',
    'meeting planner',
    'utc',
    'gmt',
    'daylight saving',
    'dst',
    'world time',
    'time difference',
    'est to gmt',
    'pst to ist',
    'call scheduling',
  ],
  related: [
    'calc/world-clock',
    'calc/timestamp-converter',
    'calc/event-countdown',
    'calc/date-difference-calculator',
    'calc/duration-calculator',
  ],
  howItWorks: [
    'Offsets and daylight saving rules come from the time zone database built into your browser, so they are as current as the browser is.',
    'Your date and time are read as wall-clock time in the source zone, turned into one exact moment, and that moment is shown in each other zone.',
    'If the clocks skip your time that day (spring forward), the nearest real time is used and you are told. If they repeat it (fall back), the first occurrence is used and you are told.',
    'The planner marks a zone as working when the hour falls inside the working day you set, on a Monday to Friday in that zone.',
  ],
  faq: [
    {
      q: 'Why do some zones show “+1 day” or “−1 day” in the planner?',
      a: 'The planner follows the day you chose in the source zone. When it is late evening in New York it is already the next morning in Tokyo, so that time is marked as the following day.',
    },
    {
      q: 'Does it know about future daylight saving changes?',
      a: 'It uses the rules your browser ships with. Governments occasionally change their rules at short notice, so for a date far ahead, check again closer to the time.',
    },
    {
      q: 'Why can I not find my zone in the list?',
      a: 'The list holds every zone your browser reports, named after a city such as Europe/Paris. Pick the city that shares your clocks. Older Safari versions cannot list zones; there the list is short, so update the browser for the full set.',
    },
    {
      q: 'Can I share a conversion?',
      a: 'Yes. The date, time and zones are kept in the page address, so copying the link reproduces the same conversion for someone else.',
    },
  ],
  limits: { maxTextBytes: 64 },
});
