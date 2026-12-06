import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/week-number', {
  input: 'Date',
  week: 'Week',
  dateOrWeek: 'Date or ISO week',
  placeholder: 'Today',
  help: 'A date written year first, or a week such as 2026-W11 (add -3 for its Wednesday). Leave it empty for today.',
  today: 'Today',
  noSuchWeek: (week: number, year: number, weeks: number) =>
    `There is no week ${week} in ${year}: that year has ${weeks} ISO weeks.`,
  summary: (date: string, week: number, year: number) => `${date} is in week ${week} of ${year}.`,
  isoWeek: 'ISO week',
  weekYear: 'Week-year',
  dayOfYear: 'Day of the year',
  dayOfYearValue: (day: number, total: number) => `${day} of ${total}`,
  notations: 'ISO 8601 notations',
  weekDate: 'Week date',
  ordinalDate: 'Ordinal date',
  calendarDate: 'Calendar date',
  theWeek: 'Monday to Sunday',
  dayColumn: 'Day',
  dateColumn: 'Date',
  weeksInYear: (year: number) => `Weeks in ${year}`,
  daysLeft: 'Days left in the year',
  daysLeftValue: (count: number) => pluralize(count, 'day'),
  summaryToday: (date: string, week: number, year: number) =>
    `Today, ${date}, is in week ${week} of ${year}.`,
  fromClock: 'An empty date means today, as this device’s clock gives it.',
  yearTitle: (year: number) => `The year ${year}`,
  isoWeeksLabel: 'ISO weeks',
  inWeeksLabel: 'In whole weeks',
  weeksAndDays: (weeks: number, days: number) => `${weeks} weeks and ${pluralize(days, 'day')}`,
  daysLabel: 'Days',
  longYearThursday: (year: number) =>
    `${year} has 53 ISO weeks: it starts on a Thursday, so it holds 53 Thursdays, and each ISO week counts in the year of its Thursday.`,
  longYearLeap: (year: number) =>
    `${year} has 53 ISO weeks: it is a leap year that starts on a Wednesday, so it holds 53 Thursdays, and each ISO week counts in the year of its Thursday.`,
  otherYear: (calendarYear: number, weekYear: number) =>
    `This date is in calendar year ${calendarYear} but in ISO week-year ${weekYear}, because its week has more days in ${weekYear}.`,
});
