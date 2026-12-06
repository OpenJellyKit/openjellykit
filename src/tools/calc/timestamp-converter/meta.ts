import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'timestamp-converter',
  category: 'calc',
  title: 'Unix Timestamp Converter',
  description:
    'Convert Unix timestamps in seconds, milliseconds, microseconds or nanoseconds to readable dates and back, in UTC and local time.',
  intro:
    'Paste a Unix timestamp from a log line or database and see the moment it refers to, or type a date and get the timestamp for it. Seconds, milliseconds, microseconds and nanoseconds are recognised automatically from the number of digits.\n\nEvery result is shown in UTC and in your own time zone, in the common machine formats: ISO 8601, RFC 2822 and the raw numbers.',
  keywords: [
    'unix time',
    'epoch',
    'timestamp',
    'epoch converter',
    'unix timestamp',
    'date to timestamp',
    'iso 8601',
    'utc',
    'milliseconds',
    'posix time',
    'time zone',
  ],
  related: [
    'code/jwt-decoder',
    'calc/unit-converter',
    'code/uuid-generator',
    'calc/date-difference-calculator',
  ],
  howItWorks: [
    'A Unix timestamp counts the seconds since midnight UTC on 1 January 1970. The number of digits tells seconds from milliseconds, microseconds and nanoseconds.',
    'Anything that is not a plain number is read as a date. ISO 8601 text such as 2026-03-14T09:30:00Z is the most reliable form.',
    'The same instant is then written out in several formats, once in UTC and once in the time zone your device is set to.',
  ],
  faq: [
    {
      q: 'How does it tell seconds from milliseconds?',
      a: 'By size. Up to 11 digits is treated as seconds, 12 to 14 as milliseconds, 15 to 17 as microseconds and 18 or more as nanoseconds. Those ranges do not overlap for any date between 1973 and the year 5138.',
    },
    {
      q: 'What time zone is a date without a zone read in?',
      a: 'It depends on whether there is a time. An ISO date on its own, such as 2026-03-14, is read as midnight UTC, while one with a time, such as 2026-03-14T09:30, is read in your local time zone as your browser reports it. The line above the results says which reading was used, and a Z or an offset such as +02:00 after the time makes it explicit.',
    },
    {
      q: 'What is the year 2038 problem?',
      a: 'Systems that store timestamps as a signed 32-bit number of seconds run out of room at 03:14:07 UTC on 19 January 2038. Modern systems use 64 bits and are unaffected.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Convert timestamp',
    intent: 'convert',
    relevance: 60,
    text: ['unixTimestamp'],
  },
});
