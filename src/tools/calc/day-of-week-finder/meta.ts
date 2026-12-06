import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'day-of-week-finder',
  category: 'calc',
  title: 'Day of the Week Finder',
  description:
    'Find which weekday any date from year 1 to 9999 falls on, with the month laid out as a calendar around it.',
  intro:
    'Type a date to see the day of the week it falls on: a birthday, a historic event, a deadline years away. The answer comes with which occurrence of that weekday it is in its month (the second Sunday of July, say), its day of the year and ISO week, and the whole month drawn as a calendar with the date marked.\n\nIt also lists the weekday of the same date in the next few years, which is handy for planning anniversaries and yearly events. Dates follow the Gregorian calendar throughout, and the calculation happens in this browser tab.',
  keywords: [
    'what day was i born',
    'what day of the week',
    'weekday calculator',
    'day finder',
    'what day is',
    'birthday weekday',
    'historical date',
    'calendar lookup',
    'nth weekday of month',
    'day name',
  ],
  related: [
    'calc/week-number',
    'calc/date-difference-calculator',
    'calc/add-subtract-days',
    'calc/printable-calendar',
    'calc/age-calculator',
  ],
  howItWorks: [
    'The date is turned into a count of whole days from a fixed starting point, and the remainder after dividing that count by seven gives the weekday. No time zone or clock is involved.',
    'The Gregorian calendar is used for every year, including years before it was adopted (the proleptic Gregorian calendar), so dates before 1582 may differ from those written in older records.',
    'The month view shows ISO 8601 week numbers in its first column, taken from the Monday in each row.',
  ],
  faq: [
    {
      q: 'Why does a date from the 1500s not match an old document?',
      a: 'Much of Europe used the Julian calendar until 1582, and Britain and its colonies until 1752. This tool counts every date in the Gregorian calendar, so a date written in Julian style will be some days off.',
    },
    {
      q: 'What formats can I type?',
      a: 'Year first: 2026-03-14, 2026/3/14, 2026.03.14 or 20260314. Day-first and month-first dates are refused rather than guessed, because 03/04 means different days in different countries.',
    },
    {
      q: 'What does “the second Sunday of July” mean here?',
      a: 'It counts how many times that weekday has occurred in the month up to and including your date. Days 1 to 7 are the first, 8 to 14 the second, and so on. Many holidays are defined this way.',
    },
  ],
});
