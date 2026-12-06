import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'date-format-converter',
  category: 'calc',
  title: 'Date Format Converter',
  description:
    'Write one date and time in ISO 8601, RFC 3339, RFC 2822, HTTP, Unix and spreadsheet formats, and spelled out in 17 languages.',
  intro:
    'Enter a moment once and copy it in whichever format you need: ISO 8601 and RFC 3339 for data and APIs, RFC 2822 for email headers, the HTTP date for web servers, Unix seconds or milliseconds for code and databases, ISO week and ordinal dates, and the serial number spreadsheets use. Below them, the same moment is written out in full, long, medium and short styles in the language you pick.\n\nInput can be an ISO style date and time, with or without a zone, a Unix timestamp, or “now”. Choose whether a time without a zone is read in your own time zone or as UTC, and whether the results are shown in your zone or in UTC.',
  keywords: [
    'iso 8601',
    'rfc 3339',
    'rfc 2822',
    'date formats',
    'timestamp to date',
    'format date',
    'utc',
    'epoch',
    'locale date',
    'http date',
    'excel date',
    'time zone offset',
  ],
  related: [
    'calc/timestamp-converter',
    'calc/relative-time-calculator',
    'calc/week-number',
    'calc/time-zone-converter',
    'calc/date-difference-calculator',
  ],
  howItWorks: [
    'A plain number is a Unix timestamp: up to 11 digits is seconds, 12 to 14 digits is milliseconds.',
    'Anything else is read as an ISO style date and time, such as 2026-03-14, 2026-03-14 09:30 or 2026-03-14T09:30:00+02:00. A Z or an offset fixes the zone; without one, the “Read a time with no zone as” setting decides.',
    'The machine formats are built digit by digit from the moment; the written-out styles come from your browser’s own date formatting for the chosen language.',
  ],
  faq: [
    {
      q: 'What is the difference between ISO 8601 and RFC 3339?',
      a: 'RFC 3339 is a strict profile of ISO 8601 for internet use: a full date, a full time and a zone, every time. For a complete date and time they usually look identical, as they do here.',
    },
    {
      q: 'Why can the written-out formats differ between browsers?',
      a: 'They come from the browser’s built-in date formatting, which follows each language’s conventions and is updated now and then. The machine formats above them never vary.',
    },
    {
      q: 'Which years can it show?',
      a: 'From the year 1 to the year 9999, the range the standard formats can write with a four-digit year.',
    },
  ],
});
