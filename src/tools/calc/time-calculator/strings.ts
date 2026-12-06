import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const pad = (value: number) => String(value).padStart(2, '0');

export const s = defineStrings('calc/time-calculator', {
  times: 'Times',
  result: 'Result',
  mode: 'Calculate',
  shift: 'A time plus or minus',
  between: 'Time between two times',
  startTime: 'Start time',
  timePlaceholder: '09:30 or 9:30 am',
  timeHelp: 'A time of day, in 24-hour form or with am or pm.',
  operation: 'Operation',
  add: 'Add',
  subtract: 'Subtract',
  amount: 'Hours, minutes and seconds',
  amountPlaceholder: '2h 45m or 2:45',
  amountHelp: 'Any mix such as 2h 45m, 2:45, 90 min or 1.5h. A number on its own is minutes.',
  endTime: 'End time',
  clock12: 'Show 12-hour times',
  now: 'Now',
  time24: (hour: number, minute: number, second: number, ms: number) =>
    `${pad(hour)}:${pad(minute)}${second || ms ? `:${pad(second)}` : ''}${ms ? `.${String(ms).padStart(3, '0')}` : ''}`,
  time12: (hour: number, minute: number, second: number, ms: number) =>
    `${hour % 12 || 12}:${pad(minute)}${second || ms ? `:${pad(second)}` : ''}${ms ? `.${String(ms).padStart(3, '0')}` : ''} ${hour < 12 ? 'AM' : 'PM'}`,
  sameDay: 'Same day',
  nextDay: 'Next day',
  previousDay: 'Previous day',
  daysLater: (count: number) => `${pluralize(count, 'day')} later`,
  daysEarlier: (count: number) => `${pluralize(count, 'day')} earlier`,
  shiftSummary: (start: string, amount: string, result: string, day: string) =>
    `${start} plus ${amount} is ${result} (${day.toLowerCase()}).`,
  shiftSummaryMinus: (start: string, amount: string, result: string, day: string) =>
    `${start} minus ${amount} is ${result} (${day.toLowerCase()}).`,
  betweenSummary: (start: string, end: string, length: string) =>
    `From ${start} to ${end} is ${length}.`,
  overnight: 'The end time is earlier than the start time, so it is taken to be on the next day.',
  resultTime: 'Time',
  day: 'Day',
  length: 'Length',
  decimalHours: 'Decimal hours',
  totalMinutes: 'Minutes',
  totalSeconds: 'Seconds',
  details: 'Details',
  iso: 'ISO 8601',
  clockTimes: 'On a 24-hour clock',
  clock12Times: 'On a 12-hour clock',
});
