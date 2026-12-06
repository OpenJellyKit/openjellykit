import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

function joinParts(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export const s = defineStrings('calc/date-difference-calculator', {
  dates: 'Dates',
  difference: 'Difference',
  startDate: 'Start date',
  endDate: 'End date',
  datePlaceholder: 'YYYY-MM-DD',
  dateHelp: 'Year first, for example 2026-03-14.',
  includeEnd: 'Include the end date',
  includeEndHelp:
    'Counts the last day as well, as in “Monday to Friday inclusive” (5 days, not 4).',
  weekend: 'Weekend for business days',
  satSun: 'Saturday and Sunday',
  friSat: 'Friday and Saturday',
  sunOnly: 'Sunday only',
  noWeekend: 'No weekend',
  startToday: 'Start today',
  endToday: 'End today',
  swap: 'Swap dates',
  span: (years: number, months: number, days: number) =>
    joinParts(
      [
        years ? pluralize(years, 'year') : '',
        months ? pluralize(months, 'month') : '',
        days || (!years && !months) ? pluralize(days, 'day') : '',
      ].filter(Boolean),
    ),
  summary: (span: string, days: string) => `${span}, ${days} in all.`,
  summaryBackwards: (span: string, days: string) =>
    `${span}, ${days} in all. The end date is before the start date.`,
  summaryDays: (days: string) => `${days}.`,
  summaryDaysBackwards: (days: string) => `${days}. The end date is before the start date.`,
  days: (count: number) => pluralize(count, 'day'),
  totalDays: 'Total days',
  yearsMonthsDays: 'Years, months and days',
  weeksAndDays: 'Weeks and days',
  weeksDays: (weeks: number, days: number) =>
    days ? `${pluralize(weeks, 'week')} and ${pluralize(days, 'day')}` : pluralize(weeks, 'week'),
  businessDays: 'Business days',
  businessDaysHint: 'Weekdays only; public holidays are not taken off.',
  otherUnits: 'In other units',
  totalMonths: 'Whole months',
  totalWeeks: 'Weeks',
  hours: 'Hours',
  minutes: 'Minutes',
  seconds: 'Seconds',
  clockNote:
    'Hours, minutes and seconds count every day as 24 hours, so a daylight saving change is not included.',
  theDates: 'The dates',
  from: 'From',
  to: 'To',
  lastCounted: 'Last day counted',
});
