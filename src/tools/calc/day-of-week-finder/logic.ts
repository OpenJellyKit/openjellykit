import {
  dayOfYear,
  daysInMonth,
  formatDate,
  formatIsoWeek,
  isLeapYear,
  isoWeekday,
  longDate,
  MAX_YEAR,
  monthGrid,
  monthName,
  parseDate,
  weekdayName,
  weekdayNames,
  type CalendarDate,
} from '@/engines/calendar-date';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** ISO weekday each choice of week start begins on. */
export const WEEK_START: Record<Inputs['weekStart'], number> = {
  monday: 1,
  sunday: 7,
  saturday: 6,
};

/** How many of the later years to list. */
export const LATER_YEARS = 6;

/** Which occurrence of its weekday in the month a day is (1 to 5), and whether it is the last. */
export function occurrence(date: CalendarDate): { n: number; last: boolean } {
  return {
    n: Math.floor((date.day - 1) / 7) + 1,
    last: date.day + 7 > daysInMonth(date.year, date.month),
  };
}

/** The same month and day in the following years; for 29 February, the following leap years. */
export function laterYears(date: CalendarDate, count = LATER_YEARS): CalendarDate[] {
  const leapDay = date.month === 2 && date.day === 29;
  const years: CalendarDate[] = [];
  for (let year = date.year + 1; year <= MAX_YEAR && years.length < count; year += 1) {
    if (leapDay && !isLeapYear(year)) continue;
    years.push({ year, month: date.month, day: date.day });
  }
  return years;
}

export function calculate(inputs: Inputs, locale?: string): Readout {
  const date = parseDate(inputs.date);
  const weekStart = WEEK_START[inputs.weekStart];
  const weekday = weekdayName(date, locale);
  const month = monthName(date.month, locale);
  const place = occurrence(date);
  const yearDays = isLeapYear(date.year) ? 366 : 365;

  const grid = monthGrid(date.year, date.month, weekStart).map((row) => [
    String(row.isoWeek),
    ...row.days.map((day) => (day === null ? '' : day === date.day ? s.marked(day) : String(day))),
  ]);

  const leapDay = date.month === 2 && date.day === 29;
  const later = laterYears(date).map((each) => [String(each.year), weekdayName(each, locale)]);
  const laterSection: ReadoutSection[] =
    later.length === 0
      ? []
      : [
          {
            kind: 'table',
            title: leapDay ? s.laterLeapYears : s.laterYears,
            columns: [s.yearColumn, s.weekdayColumn],
            rows: later,
          },
        ];

  return {
    summary: { tone: 'info', text: s.summary(formatDate(date), weekday) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.weekday, value: weekday },
          {
            label: s.occurrence,
            value: s.occurrenceValue(place.n, weekday, month),
            hint: place.last ? s.lastOne(weekday, month) : undefined,
          },
          { label: s.isoWeekday, value: String(isoWeekday(date)), hint: s.isoWeekdayHint },
        ],
      },
      {
        kind: 'rows',
        title: s.details,
        rows: [
          { label: s.longForm, value: longDate(date, locale) },
          { label: s.dayOfYear, value: s.dayOfYearValue(dayOfYear(date), yearDays) },
          { label: s.isoWeek, value: formatIsoWeek(date, false), mono: true },
          {
            label: s.monthLength,
            value: s.monthLengthValue(daysInMonth(date.year, date.month)),
          },
          { label: s.leapYear, value: isLeapYear(date.year) ? s.yes : s.no },
        ],
      },
      {
        kind: 'table',
        title: s.calendarTitle(month, date.year),
        columns: [s.weekColumn, ...weekdayNames(weekStart, locale)],
        rows: grid,
        numeric: [0, 1, 2, 3, 4, 5, 6, 7],
      },
      { kind: 'note', tone: 'neutral', text: s.markedNote },
      ...laterSection,
    ],
  };
}
