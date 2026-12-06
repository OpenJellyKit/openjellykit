import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'week-number',
  category: 'calc',
  title: 'ISO Week Number Finder',
  description:
    'Find the ISO 8601 week number, week-year and day of the year for any date, or the dates of any week.',
  intro:
    'Type a date to see which ISO week it falls in, the week-year that week belongs to, and its day number within the year. The Monday-to-Sunday span of that week is listed too, along with the date in ISO week and ordinal notation.\n\nIt also works the other way round: enter a week such as 2026-W11 to see its seven dates. Week numbers here follow ISO 8601, the system used across Europe and in most planning and payroll software, where weeks start on Monday.',
  keywords: [
    'what week is it',
    'week of the year',
    'calendar week',
    'kw',
    'iso 8601 week',
    'week date',
    'ordinal date',
    'day of year',
    'julian day number',
    'week to date',
  ],
  related: [
    'calc/date-difference-calculator',
    'calc/add-subtract-days',
    'calc/date-format-converter',
    'calc/working-days-calculator',
  ],
  howItWorks: [
    'ISO weeks run from Monday to Sunday. Week 1 of a year is the week that holds its first Thursday, which is the same as the week holding 4 January.',
    'Because of that rule, the first days of January can belong to the last week of the previous year, and the last days of December to week 1 of the next. The week-year shows which year the week counts in.',
    'A year has 53 ISO weeks when it starts on a Thursday, or on a Wednesday in a leap year; otherwise it has 52.',
  ],
  faq: [
    {
      q: 'Why does 1 January show as week 52 or 53?',
      a: 'If 1 January falls on a Friday, Saturday or Sunday, its week has more days in the old year than in the new one, so ISO 8601 counts it as the last week of the old year.',
    },
    {
      q: 'Does this use US week numbers?',
      a: 'No. Some US calendars start weeks on Sunday and call the week holding 1 January week 1, which can give a number one higher. This tool uses only the ISO 8601 rules.',
    },
    {
      q: 'What is the “day of the year” used for?',
      a: 'It numbers the days from 1 on 1 January to 365, or 366 in a leap year. It is sometimes called the Julian date in manufacturing and logistics, though astronomers use that name for something else.',
    },
  ],
});
