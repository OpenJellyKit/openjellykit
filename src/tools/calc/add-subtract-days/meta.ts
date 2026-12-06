import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-subtract-days',
  category: 'calc',
  title: 'Add or Subtract Days From a Date',
  description:
    'Find the date a number of days, weeks, months, years or business days before or after any date, with its weekday and ISO week.',
  intro:
    'Pick a start date, choose whether to go forward or back, and say how far: days, weeks, months, years or business days. The answer appears as you type, with its weekday, its ISO week and how many calendar days away it is.\n\nUse it for deadlines (“30 days from the invoice date”), notice periods, follow-up dates or anything else counted from a fixed day. Business days skip the weekend you choose, so ten business days from a Friday lands on the right Friday two weeks later.',
  keywords: [
    'date calculator',
    'days from today',
    'days from date',
    'date plus days',
    'days ago',
    'deadline calculator',
    'business days from date',
    'add months to date',
    'add weeks',
    'future date',
    'past date',
  ],
  related: [
    'calc/date-difference-calculator',
    'calc/working-days-calculator',
    'calc/week-number',
    'calc/age-calculator',
    'calc/time-calculator',
  ],
  howItWorks: [
    'The date is read as a whole calendar day, so time zones and daylight saving never move it.',
    'Days and weeks are added one calendar day at a time, leap days included.',
    'Months and years keep the day of the month. When the target month is too short, as with 31 January plus one month, the last day of that month is used and a note says so.',
    'Business days count only days outside the chosen weekend; the start date itself is never counted.',
  ],
  faq: [
    {
      q: 'Does the start date count as day one?',
      a: 'No. Adding one day to 14 March gives 15 March, and adding one business day to a Friday gives the next Monday. Zero returns the start date itself.',
    },
    {
      q: 'What happens with 31 January plus one month?',
      a: 'February has no 31st, so the answer is the last day of February: the 28th, or the 29th in a leap year. The result says when this has happened.',
    },
    {
      q: 'Are public holidays skipped in business days?',
      a: 'No, only the weekend is skipped. To leave out public holidays as well, use the working days calculator.',
    },
    {
      q: 'How far can I go?',
      a: 'Any date from the year 1 to the year 9999, and up to 100,000 business days at a time. Amounts must be whole numbers.',
    },
  ],
});
