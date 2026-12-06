import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'] as const;

export const s = defineStrings('calc/day-of-week-finder', {
  date: 'Date',
  dateHelp: 'Year first, for example 2026-03-14 or 1969/7/20. Any year from 1 to 9999.',
  weekStart: 'Weeks start on',
  monday: 'Monday',
  sunday: 'Sunday',
  saturday: 'Saturday',
  input: 'Date',
  result: 'Day of the week',
  today: 'Today',
  summary: (date: string, weekday: string) => `${date} is a ${weekday}.`,
  weekday: 'Weekday',
  occurrence: 'In its month',
  occurrenceValue: (n: number, weekday: string, month: string) =>
    `The ${ORDINALS[n - 1] ?? String(n)} ${weekday} of ${month}`,
  lastOne: (weekday: string, month: string) => `It is also the last ${weekday} of ${month}.`,
  isoWeekday: 'ISO weekday number',
  isoWeekdayHint: 'Monday is 1, Sunday is 7',
  details: 'About this date',
  longForm: 'In full',
  dayOfYear: 'Day of the year',
  dayOfYearValue: (day: number, total: number) => `${day} of ${total}`,
  isoWeek: 'ISO week',
  monthLength: 'Days in this month',
  monthLengthValue: (count: number) => pluralize(count, 'day'),
  leapYear: 'Leap year',
  yes: 'Yes',
  no: 'No',
  calendarTitle: (month: string, year: number) => `${month} ${year}`,
  weekColumn: 'Week',
  marked: (day: number) => `[${day}]`,
  markedNote: 'The date you entered is shown in square brackets.',
  laterYears: 'The same date in later years',
  laterLeapYears: '29 February in later leap years',
  yearColumn: 'Year',
  weekdayColumn: 'Weekday',
});
