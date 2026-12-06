import {
  addDays,
  dateFromDayNumber,
  dayOfYear,
  formatDate,
  formatIsoWeek,
  formatOrdinalDate,
  isLeapYear,
  isoWeek,
  isoWeekday,
  localDate,
  longDate,
  MAX_YEAR,
  MIN_YEAR,
  parseDate,
  toDayNumber,
  weekdayName,
  weeksInIsoYear,
  type CalendarDate,
} from '@/engines/calendar-date';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

const WEEK_PATTERN = /^(\d{4})-?W(\d{1,2})(?:-?([1-7]))?$/i;

/** The Monday that starts ISO week 1: the week holding 4 January. */
function weekOneMonday(weekYear: number): number {
  const fourth = toDayNumber({ year: weekYear, month: 1, day: 4 });
  return fourth - (isoWeek({ year: weekYear, month: 1, day: 4 }).weekday - 1);
}

/** Reads a date, or an ISO week (2026-W11, 2026W113, 2026-W11-3) as its day. */
export function readDate(input: string): CalendarDate {
  const match = WEEK_PATTERN.exec(input.trim());
  if (!match) return parseDate(input);
  const [, y = '', w = '', d] = match;
  const weekYear = Number(y);
  const week = Number(w);
  if (weekYear < MIN_YEAR || weekYear > MAX_YEAR) return parseDate(`${y}-01-01`);
  const weeks = weeksInIsoYear(weekYear);
  if (week < 1 || week > weeks) throw new ToolError(s.noSuchWeek(week, weekYear, weeks));
  return dateFromDayNumber(weekOneMonday(weekYear) + (week - 1) * 7 + Number(d ?? 1) - 1);
}

export type YearInWeeks = {
  /** 365 or 366. */
  days: number;
  /** ISO weeks in the ISO week-year of the same number: 52 or 53. */
  isoWeeks: number;
  /** Whole weeks in the calendar year: always 52. */
  wholeWeeks: number;
  /** Days left over after the whole weeks: 1, or 2 in a leap year. */
  extraDays: number;
  /** Why a year has 53 ISO weeks; null when it has 52. */
  longBecause: 'starts-thursday' | 'leap-starts-wednesday' | null;
};

/** A calendar year measured in weeks, both as plain days and as ISO 8601 counts them. */
export function yearInWeeks(year: number): YearInWeeks {
  const days = isLeapYear(year) ? 366 : 365;
  const isoWeeks = weeksInIsoYear(year);
  const firstWeekday = isoWeekday({ year, month: 1, day: 1 });
  const longBecause =
    isoWeeks === 53
      ? firstWeekday === 4
        ? ('starts-thursday' as const)
        : ('leap-starts-wednesday' as const)
      : null;
  return { days, isoWeeks, wholeWeeks: Math.floor(days / 7), extraDays: days % 7, longBecause };
}

/** Reads the date field; empty means today on the device's clock. */
function chosenDate(input: string, nowMs: number): { date: CalendarDate; today: boolean } {
  if (input.trim() === '') return { date: localDate(nowMs), today: true };
  return { date: readDate(input), today: false };
}

export function calculate(inputs: Inputs, locale?: string, nowMs: number = Date.now()): Readout {
  const { date, today } = chosenDate(inputs.date, nowMs);
  const week = isoWeek(date);
  const yearDays = isLeapYear(date.year) ? 366 : 365;
  const day = dayOfYear(date);
  const monday = toDayNumber(date) - (week.weekday - 1);
  const days: string[][] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    // The first and last weeks of year 1 and 9999 reach past the supported range.
    if (monday + offset < toDayNumber({ year: MIN_YEAR, month: 1, day: 1 })) continue;
    if (monday + offset > toDayNumber({ year: MAX_YEAR, month: 12, day: 31 })) continue;
    const each = addDays(date, monday + offset - toDayNumber(date));
    days.push([weekdayName(each, locale), formatDate(each)]);
  }
  const notes: ReadoutSection[] =
    week.weekYear === date.year
      ? []
      : [{ kind: 'note', tone: 'info', text: s.otherYear(date.year, week.weekYear) }];
  if (today) notes.unshift({ kind: 'note', tone: 'info', text: s.fromClock });
  // A week typed in names its week-year; a date names its calendar year.
  const yearAsked = WEEK_PATTERN.test(inputs.date.trim()) ? week.weekYear : date.year;
  const year = yearInWeeks(yearAsked);
  const yearSections: ReadoutSection[] = [
    {
      kind: 'stats',
      title: s.yearTitle(yearAsked),
      stats: [
        { label: s.isoWeeksLabel, value: String(year.isoWeeks) },
        { label: s.inWeeksLabel, value: s.weeksAndDays(year.wholeWeeks, year.extraDays) },
        { label: s.daysLabel, value: String(year.days) },
      ],
    },
  ];
  if (year.longBecause) {
    yearSections.push({
      kind: 'note',
      tone: 'info',
      text:
        year.longBecause === 'starts-thursday'
          ? s.longYearThursday(yearAsked)
          : s.longYearLeap(yearAsked),
    });
  }
  const summary = (today ? s.summaryToday : s.summary)(
    longDate(date, locale),
    week.week,
    week.weekYear,
  );
  return {
    summary: { tone: 'info', text: summary },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.isoWeek, value: String(week.week) },
          { label: s.weekYear, value: String(week.weekYear) },
          { label: s.dayOfYear, value: s.dayOfYearValue(day, yearDays) },
        ],
      },
      ...notes,
      ...yearSections,
      {
        kind: 'rows',
        title: s.notations,
        rows: [
          { label: s.weekDate, value: formatIsoWeek(date), mono: true, copy: true },
          { label: s.isoWeek, value: formatIsoWeek(date, false), mono: true, copy: true },
          { label: s.ordinalDate, value: formatOrdinalDate(date), mono: true, copy: true },
          { label: s.calendarDate, value: formatDate(date), mono: true, copy: true },
          { label: s.weeksInYear(week.weekYear), value: String(weeksInIsoYear(week.weekYear)) },
          { label: s.daysLeft, value: s.daysLeftValue(yearDays - day) },
        ],
      },
      { kind: 'table', title: s.theWeek, columns: [s.dayColumn, s.dateColumn], rows: days },
    ],
  };
}
