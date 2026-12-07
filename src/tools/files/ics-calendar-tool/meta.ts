import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ics-calendar-tool',
  category: 'files',
  title: 'ICS Calendar Viewer & Builder',
  description:
    'Inspect .ics iCalendar files, read recurrence rules and attendees, export events to CSV or JSON, or build a fresh .ics invite offline.',
  intro:
    'Calendar invites and schedule exports arrive as .ics (iCalendar) files—plain-text RFC 5545 records whose folded lines, timezone parameters, and recurrence rules are awkward to read by eye. Drop or paste any .ics file here to inspect every event, attendee response, alarm, and recurrence schedule in chronological order, extract a single event, or export the whole calendar to CSV or JSON.\n\nYou can also switch to Create event to generate a standards-compliant .ics invite with reminders, locations, attendees, and recurring rules. Schedules and invite lists are personal data, so every parse, conversion, and .ics export runs 100% locally in your browser with zero uploads.',
  keywords: [
    'ics viewer',
    'ics file viewer',
    'ical viewer',
    'open ics file',
    'ics to csv',
    'ics to json',
    'ical to csv',
    'calendar file viewer',
    'ics generator',
    'create ics file',
    'ics builder',
    'icalendar parser',
    'rrule viewer',
    'calendar invite viewer',
  ],
  related: [
    'files/eml-viewer',
    'files/vcf-contacts-converter',
    'data/csv-json-converter',
    'calc/time-zone-converter',
    'calc/date-difference-calculator',
  ],
  howItWorks: [
    'Folded RFC 5545 content lines (CRLF followed by space or tab) are unfolded first, then each VCALENDAR header, VEVENT block, and nested VALARM is parsed with full parameter and escape-sequence support.',
    'Start and end timestamps preserve all-day DATE values, UTC timestamps, and named TZID zones, computing event durations from DTEND or ISO 8601 DURATION fields.',
    'Recurrence rules (RRULE) are decoded into plain-language summaries covering frequency, interval, weekdays, occurrence counts, and end dates.',
    'Exports write RFC 4180 CSV for spreadsheets, structured JSON for scripts, or CRLF line-folded RFC 5545 .ics files ready for any standards-compliant calendar app.',
  ],
  faq: [
    {
      q: 'What does an .ics file contain?',
      a: 'An .ics (iCalendar, RFC 5545) file stores calendar events (VEVENT), reminders (VALARM), timezone definitions (VTIMEZONE), organizer and attendee email addresses, participation status, locations, and recurrence rules in plain UTF-8 text.',
    },
    {
      q: 'Can I convert an .ics calendar to CSV or Excel?',
      a: 'Yes. Open or paste your .ics file, select CSV in the export bar, and download the .csv file. Every event is written with columns for title, start, end, all-day flag, timezone, duration, location, status, recurrence, organizer, attendees, description, and UID.',
    },
    {
      q: 'Can I extract a single event from a multi-event .ics file?',
      a: 'Yes. Each event card in the timeline includes a Save .ics button that wraps just that single event in a valid VCALENDAR envelope for download.',
    },
    {
      q: 'Are my calendar events or attendee emails uploaded anywhere?',
      a: 'No. Everything is parsed, displayed, converted, and generated directly inside this browser tab with zero network requests.',
    },
  ],
  accepts: {
    kinds: ['text/calendar'],
    maxFiles: 1,
    action: 'Inspect calendar',
    intent: 'inspect',
    relevance: 92,
    bestFor: ['text/calendar'],
  },
  produces: { kinds: ['text/calendar', 'text/csv', 'application/json'] },
  limits: { maxTextBytes: 10 * 1024 * 1024 },
});
