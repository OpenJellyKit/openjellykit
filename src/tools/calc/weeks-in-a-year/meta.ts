import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'weeks-in-a-year',
  category: 'calc',
  title: 'How Many Weeks in a Year',
  description:
    'See how many weeks a year has: 52 weeks and 1 or 2 days by the calendar, or 52 or 53 ISO weeks, for the current year or any year you choose.',
  intro:
    'A year of 365 days is 52 weeks and 1 day, and a leap year of 366 days is 52 weeks and 2 days. Counted that way, every year has 52 whole weeks with a day or two left over.\n\nNumbered weeks work differently. The ISO 8601 week calendar, used in diaries, payroll and planning software, splits no week between two years, so it gives each year either 52 or 53 full weeks. This page opens on the date your device gives for today and shows both counts for that year. Enter a date in any other year, or a week such as 2032-W53, to count that year instead.',
  keywords: [
    'weeks per year',
    '52 weeks',
    '53 weeks',
    'iso long year',
    'days in a year',
    'leap year weeks',
    'week count',
    'number of weeks',
  ],
  related: [
    'calc/todays-date',
    'calc/printable-calendar',
    'calc/working-days-calculator',
    'calc/date-difference-calculator',
  ],
  howItWorks: [
    'A calendar year has 365 days, or 366 in a leap year. Divided by seven, that is 52 whole weeks with 1 or 2 days over, the same for every year of each kind.',
    'ISO 8601 weeks run Monday to Sunday, and each belongs to the year that holds its Thursday. A year therefore has as many ISO weeks as it has Thursdays: 53 when it starts on a Thursday, or is a leap year starting on a Wednesday, and 52 otherwise.',
    'With the date box empty, the page reads today from your device’s clock. Type a date in another year, or a week such as 2032-W01, to count that year.',
  ],
  faq: [
    {
      q: 'Does a year have 52 or 53 weeks?',
      a: 'Both answers are in use. Counted in days, every year is 52 weeks plus 1 day, or plus 2 days in a leap year. Counted in ISO weeks, which always run Monday to Sunday and are never split between years, most years have 52 and 71 years in every 400 have 53.',
    },
    {
      q: 'Which years have 53 ISO weeks?',
      a: 'A year whose 1 January is a Thursday, or a leap year whose 1 January is a Wednesday. Both hold 53 Thursdays, and an ISO week counts in the year that holds its Thursday. Examples are 2015, 2020, 2026, 2032, 2037 and 2043.',
    },
    {
      q: 'Where do the spare days go in a 52-week year?',
      a: 'The day or two left over fall in a week shared with the neighbouring year. ISO 8601 gives that whole week to the year holding its Thursday, so the first days of January can sit in the last week of the old year, and the last days of December in week 1 of the next.',
    },
    {
      q: 'Why does a 53-week year matter?',
      a: 'Anything paid, saved or planned by the week has one more week to cover in a long year: weekly wages, a weekly savings plan, a retail calendar or a sprint schedule. Check the count for a year before you set a weekly budget for it.',
    },
    {
      q: 'Where does today’s date come from?',
      a: 'From your device’s clock, read by this page; nothing is looked up online. With the date box empty, the figures are for the year the clock shows when you open the page.',
    },
  ],
  preset: { of: 'calc/week-number', values: { date: '' } },
});
