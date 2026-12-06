import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'date-difference-calculator',
  category: 'calc',
  title: 'Date Difference Calculator',
  description:
    'Find how far apart two dates are in years, months and days, in total days and weeks, and in business days.',
  intro:
    'Enter two dates to see the time between them broken down three ways: as years, months and days; as a plain count of days and weeks; and as business days, with the weekend of your choice left out.\n\nTick “Include the end date” when both the first and the last day should count, as when you work out how long a booking or a leave period lasts. Dates are whole calendar days, so time zones and daylight saving never shift the answer.',
  keywords: [
    'days between dates',
    'how many days',
    'count days',
    'date duration',
    'days until',
    'days since',
    'weeks between dates',
    'business days',
    'date span',
    'time between dates',
  ],
  related: [
    'calc/working-days-calculator',
    'calc/add-subtract-days',
    'calc/age-calculator',
    'calc/week-number',
    'calc/duration-calculator',
  ],
  howItWorks: [
    'Both dates are read as whole days in the Gregorian calendar, from year 1 to year 9999, with no time of day or time zone involved.',
    'Years and months are counted first, as the most whole months that fit after the start date; the days left over make up the rest.',
    'Business days count every day from the start date up to, but not including, the end date (or including it, if you tick the box) that is not on the chosen weekend.',
  ],
  faq: [
    {
      q: 'Is the end date counted?',
      a: 'Not by default: from 1 March to 2 March is one day. Tick “Include the end date” to count both ends, which adds one day to the totals, and one business day when the end date is a weekday.',
    },
    {
      q: 'How are months counted when they have different lengths?',
      a: 'A month is counted when the same day number is reached in a later month. If that month is shorter, its last day counts instead, so 31 January to 28 February is one month.',
    },
    {
      q: 'Are public holidays taken out of the business days?',
      a: 'No. This tool removes only the weekend days you choose. The working days calculator can also take out a list of public holidays.',
    },
    {
      q: 'Can I enter dates as day/month/year?',
      a: 'Dates are written year first (2026-03-14, 2026/3/14 or 20260314) so that 03/04 can never be read the wrong way round. Other orders are refused with a message rather than guessed.',
    },
  ],
});
