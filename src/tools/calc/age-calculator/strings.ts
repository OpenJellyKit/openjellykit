import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

function joinParts(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export const s = defineStrings('calc/age-calculator', {
  dates: 'Dates',
  age: 'Age',
  birthDate: 'Date of birth',
  datePlaceholder: 'YYYY-MM-DD',
  dateHelp: 'Year first, for example 1990-06-15.',
  asOf: 'Age on',
  asOfPlaceholder: 'Today',
  asOfHelp: 'Leave empty for today, or enter another date to see the age on that day.',
  today: 'Use today',
  bornAfter: 'The date of birth is after the date the age is worked out for.',
  bornAfterHint: 'Check the two dates, or clear the “Age on” field to use today.',
  span: (years: number, months: number, days: number) =>
    joinParts(
      [
        pluralize(years, 'year'),
        months ? pluralize(months, 'month') : '',
        days ? pluralize(days, 'day') : '',
      ].filter(Boolean),
    ),
  summary: (span: string) => `${span} old.`,
  summaryBirthday: (span: string, years: number) =>
    `${span} old. This is the ${years === 0 ? 'day of birth' : 'birthday'}.`,
  years: 'Age in years',
  nextBirthday: 'Next birthday',
  inDays: (days: number) => (days === 1 ? 'Tomorrow' : `In ${pluralize(days, 'day')}`),
  turning: (date: string, age: number) => `${date}, turning ${age}`,
  totalDays: 'Days lived',
  exactAge: 'Exact age',
  yearsMonthsDays: 'Years, months and days',
  totalMonths: 'Months',
  totalWeeks: 'Weeks',
  weeksDays: (weeks: number, days: number) =>
    days ? `${pluralize(weeks, 'week')} and ${pluralize(days, 'day')}` : pluralize(weeks, 'week'),
  totalHours: 'Hours (about)',
  born: 'Born on',
  leapDay:
    'Born on 29 February: in years without one, this tool counts the birthday on 28 February.',
  noNextBirthday: 'Beyond the year 9999',
});
