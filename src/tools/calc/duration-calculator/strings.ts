import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/duration-calculator', {
  durations: 'Durations',
  total: 'Total',
  entries: 'Durations, one per line',
  entriesHelp:
    'Mix formats freely: 1h 30m, 2:20:00, 45 min, PT1H. Start a line with - to subtract it.',
  entriesPlaceholder: '1h 30m\n2:20:00\n-15 min',
  sample: '1h 30m\n2:20:00\n45 min\n-15m\nPT2H5M30S',
  bare: 'A number on its own means',
  seconds: 'Seconds',
  minutes: 'Minutes',
  hours: 'Hours',
  enterDurations: 'Enter at least one duration.',
  tooManyLines: (max: string) => `Use at most ${max} lines.`,
  lineError: (line: number, message: string) => `Line ${line}: ${message}`,
  summary: (clock: string, words: string) => `Total ${clock} (${words}).`,
  words: (days: number, hours: number, minutes: number, seconds: number, ms: number) => {
    const parts = [
      days ? pluralize(days, 'day') : '',
      hours ? pluralize(hours, 'hour') : '',
      minutes ? pluralize(minutes, 'minute') : '',
      seconds || (!days && !hours && !minutes && !ms) ? pluralize(seconds, 'second') : '',
      ms ? pluralize(ms, 'millisecond') : '',
    ].filter(Boolean);
    return parts.join(' ');
  },
  totalTooLong: 'The total is longer than this tool can add up (about 31,000 years).',
  negative: (words: string) => `minus ${words}`,
  clock: 'Hours:minutes:seconds',
  totalSeconds: 'Seconds',
  totalMinutes: 'Minutes',
  totalHours: 'Hours',
  totalDays: 'Days (24 hours each)',
  formats: 'Other formats',
  iso: 'ISO 8601',
  isoHint: 'Days are written as 24 hours, as a day is not always 24 hours long on a calendar.',
  breakdown: 'Days, hours, minutes and seconds',
  lines: 'Line by line',
  lineColumn: 'Line',
  inputColumn: 'Entry',
  valueColumn: 'Read as',
  runningColumn: 'Running total',
});
