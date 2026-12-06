import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'unix-timestamp-converter',
  category: 'calc',
  title: 'Current Unix Epoch Time',
  description:
    'See the Unix epoch time of the moment you open the page, then turn any timestamp into a date or a date into a timestamp.',
  intro:
    'This page opens on “now”: the number of seconds and milliseconds since 1 January 1970 UTC at the moment the page loaded, alongside the same moment in ISO 8601 and RFC 2822. Press “Current time” to take a fresh reading; the figure does not tick on its own.\n\nReplace “now” with a timestamp from a log, an API response or a database row to see the date it stands for, or type a date to get its timestamp. Seconds, milliseconds, microseconds and nanoseconds are told apart by their length.',
  keywords: [
    'epoch now',
    'current timestamp',
    'unix time now',
    'seconds since 1970',
    'epoch to date',
    'date to epoch',
    'posix time',
    'timestamp in milliseconds',
  ],
  faq: [
    {
      q: 'Does the number update by itself?',
      a: 'No. It shows the moment the page was opened, or the moment you last pressed “Current time”. Press the button again, or type “now”, for a fresh reading.',
    },
    {
      q: 'Is Unix time the same everywhere in the world?',
      a: 'Yes. It counts seconds from a fixed instant in UTC, so at any given moment it has the same value in every time zone. Only the way it is shown as a local date differs.',
    },
    {
      q: 'Does Unix time count leap seconds?',
      a: 'No. Every Unix day is exactly 86,400 seconds, so a leap second is not given a number of its own. That is why Unix time can be turned into a date with plain arithmetic.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Show epoch time',
    intent: 'convert',
    relevance: 55,
    text: ['unixTimestamp'],
  },
  preset: { of: 'calc/timestamp-converter', values: { input: 'now' } },
});
