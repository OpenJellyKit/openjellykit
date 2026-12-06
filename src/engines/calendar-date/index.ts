/**
 * Calendar-date engine: whole days in the proleptic Gregorian calendar, with no
 * time zone in sight.
 *
 * Dates are plain { year, month, day } records and arithmetic runs on day
 * numbers (days since 1970-01-01), so nothing depends on the device's zone or
 * on daylight saving. Used by the date difference, add or subtract days, age,
 * working days and week number tools, and (for parseDateTime) by the date
 * format and relative time tools.
 */
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

export type CalendarDate = { year: number; month: number; day: number };

export const MIN_YEAR = 1;
export const MAX_YEAR = 9999;

const DAY_MS = 86_400_000;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function daysInMonth(year: number, month: number): number {
  return month === 2 && isLeapYear(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);
}

/** Days since 1970-01-01 (negative before it). Valid for any year, including 0 and below. */
export function toDayNumber({ year, month, day }: CalendarDate): number {
  // Count from 1 March so that the leap day falls at the end of the counting year.
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const shiftedMonth = month > 2 ? month - 3 : month + 9;
  const dayOfYear = Math.floor((153 * shiftedMonth + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

/** The inverse of toDayNumber. */
export function fromDayNumber(dayNumber: number): CalendarDate {
  const z = dayNumber + 719_468;
  const era = Math.floor(z / 146_097);
  const dayOfEra = z - era * 146_097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36_524) -
      Math.floor(dayOfEra / 146_096)) /
      365,
  );
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shiftedMonth = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * shiftedMonth + 2) / 5) + 1;
  const month = shiftedMonth < 10 ? shiftedMonth + 3 : shiftedMonth - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

function assertYear(year: number): void {
  if (year < MIN_YEAR || year > MAX_YEAR) throw new ToolError(s.yearRange(MIN_YEAR, MAX_YEAR));
}

/** fromDayNumber, refusing a day outside the years this engine supports. */
export function dateFromDayNumber(dayNumber: number): CalendarDate {
  const date = fromDayNumber(dayNumber);
  assertYear(date.year);
  return date;
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** 2026-03-14 */
export function formatDate({ year, month, day }: CalendarDate): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function compareDates(a: CalendarDate, b: CalendarDate): number {
  return toDayNumber(a) - toDayNumber(b);
}

const DATE_PATTERN = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/;
const COMPACT_DATE_PATTERN = /^(\d{4})(\d{2})(\d{2})$/;

function checkedDate(year: number, month: number, day: number, text: string): CalendarDate {
  assertYear(year);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new ToolError(s.noSuchDay(text), {
      detail: month >= 1 && month <= 12 ? s.noSuchDayHint(month, daysInMonth(year, month)) : '',
    });
  }
  return { year, month, day };
}

/**
 * Reads a date written year first: 2026-03-14, 2026/3/14, 2026.03.14 or
 * 20260314. Day-first and month-first orders are refused rather than guessed.
 */
export function parseDate(input: string): CalendarDate {
  const text = input.trim();
  if (!text) throw new ToolError(s.enterDate);
  const match = DATE_PATTERN.exec(text) ?? COMPACT_DATE_PATTERN.exec(text);
  if (!match) throw new ToolError(s.notADate(text), { detail: s.dateFormatHint });
  const parts =
    match.length === 5 ? [match[1], match[3], match[4]] : [match[1], match[2], match[3]];
  const [year, month, day] = parts.map(Number) as [number, number, number];
  return checkedDate(year, month, day, text);
}

/** The calendar date on the device's clock at the given instant. */
export function localDate(ms: number): CalendarDate {
  const date = new Date(ms);
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/** 1 for Monday to 7 for Sunday, as ISO 8601 numbers them. */
export function isoWeekday(date: CalendarDate): number {
  const dayNumber = toDayNumber(date);
  // 1970-01-01 was a Thursday.
  return ((((dayNumber % 7) + 7 + 3) % 7) + 1) as number;
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  return dateFromDayNumber(toDayNumber(date) + days);
}

/**
 * Moves by whole months. A day that the target month lacks becomes that
 * month's last day: 31 January plus one month is 28 or 29 February.
 */
export function addMonths(date: CalendarDate, months: number): CalendarDate {
  const index = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = index - year * 12 + 1;
  assertYear(year);
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

export function addYears(date: CalendarDate, years: number): CalendarDate {
  return addMonths(date, years * 12);
}

export type CalendarDifference = {
  /** -1 when the second date is earlier than the first, otherwise 1. */
  sign: 1 | -1;
  years: number;
  months: number;
  days: number;
  /** Whole months, years included. */
  totalMonths: number;
  /** Days between the two, always zero or more. */
  totalDays: number;
};

/**
 * The span from one date to another in years, months and days: the most whole
 * months that fit (counted from the earlier date, with month ends clamped as
 * in addMonths), then the days left over.
 */
export function diffCalendar(from: CalendarDate, to: CalendarDate): CalendarDifference {
  const sign = compareDates(to, from) < 0 ? -1 : 1;
  const [start, end] = sign === 1 ? [from, to] : [to, from];
  let totalMonths = (end.year - start.year) * 12 + (end.month - start.month);
  if (totalMonths > 0 && compareDates(addMonths(start, totalMonths), end) > 0) totalMonths -= 1;
  const days = toDayNumber(end) - toDayNumber(addMonths(start, totalMonths));
  return {
    sign,
    years: Math.floor(totalMonths / 12),
    months: totalMonths % 12,
    days,
    totalMonths,
    totalDays: toDayNumber(end) - toDayNumber(start),
  };
}

export function dayOfYear(date: CalendarDate): number {
  return toDayNumber(date) - toDayNumber({ year: date.year, month: 1, day: 1 }) + 1;
}

export type IsoWeek = { weekYear: number; week: number; weekday: number };

/** ISO 8601 week: weeks start on Monday and belong to the year their Thursday is in. */
export function isoWeek(date: CalendarDate): IsoWeek {
  const weekday = isoWeekday(date);
  const thursday = fromDayNumber(toDayNumber(date) + 4 - weekday);
  return {
    weekYear: thursday.year,
    week: Math.floor((dayOfYear(thursday) - 1) / 7) + 1,
    weekday,
  };
}

/** 52 or 53. */
export function weeksInIsoYear(year: number): number {
  return isoWeek({ year, month: 12, day: 28 }).week;
}

/** The date in full, in the reader's language: "Saturday, 14 March 2026". */
export function longDate(date: CalendarDate, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' }).format(
    toDayNumber(date) * DAY_MS,
  );
}

/** The weekday's name in the reader's language: "Saturday". */
export function weekdayName(date: CalendarDate, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    toDayNumber(date) * DAY_MS,
  );
}

/** ISO 8601 week date: 2026-W11-6, or 2026-W11 without the weekday. */
export function formatIsoWeek(date: CalendarDate, withWeekday = true): string {
  const { weekYear, week, weekday } = isoWeek(date);
  return `${pad(weekYear, 4)}-W${pad(week)}${withWeekday ? `-${weekday}` : ''}`;
}

/** ISO 8601 ordinal date: 2026-073. */
export function formatOrdinalDate(date: CalendarDate): string {
  return `${pad(date.year, 4)}-${pad(dayOfYear(date), 3)}`;
}

export type Weekend = 'sat-sun' | 'fri-sat' | 'sun' | 'none';

const WEEKEND_DAYS: Record<Weekend, readonly number[]> = {
  'sat-sun': [6, 7],
  'fri-sat': [5, 6],
  sun: [7],
  none: [],
};

/** ISO weekday numbers of a weekend pattern. */
export function weekendDays(weekend: Weekend): ReadonlySet<number> {
  return new Set(WEEKEND_DAYS[weekend]);
}

export type WorkdayCount = {
  /** Days that are neither weekend nor holiday. */
  workdays: number;
  calendarDays: number;
  weekendDays: number;
  /** Holidays that fall on a day that would otherwise be worked. */
  holidays: number;
};

/**
 * Counts the days from `first` to `last`, both included. `holidays` holds day
 * numbers; a holiday on a weekend is not counted twice.
 */
export function countWorkdays(
  first: number,
  last: number,
  weekend: ReadonlySet<number>,
  holidays: ReadonlySet<number> = new Set(),
): WorkdayCount {
  if (last < first) return { workdays: 0, calendarDays: 0, weekendDays: 0, holidays: 0 };
  const calendarDays = last - first + 1;
  const fullWeeks = Math.floor(calendarDays / 7);
  let weekendCount = fullWeeks * weekend.size;
  const firstWeekday = isoWeekday(fromDayNumber(first));
  for (let offset = 0; offset < calendarDays % 7; offset += 1) {
    const weekday = ((firstWeekday - 1 + fullWeeks * 7 + offset) % 7) + 1;
    if (weekend.has(weekday)) weekendCount += 1;
  }
  let holidayCount = 0;
  for (const holiday of holidays) {
    if (holiday < first || holiday > last) continue;
    if (!weekend.has(isoWeekday(fromDayNumber(holiday)))) holidayCount += 1;
  }
  return {
    workdays: calendarDays - weekendCount - holidayCount,
    calendarDays,
    weekendDays: weekendCount,
    holidays: holidayCount,
  };
}

export const MAX_WORKDAY_STEP = 100_000;

export function isWorkday(
  dayNumber: number,
  weekend: ReadonlySet<number>,
  holidays: ReadonlySet<number> = new Set(),
): boolean {
  return !weekend.has(isoWeekday(fromDayNumber(dayNumber))) && !holidays.has(dayNumber);
}

/**
 * The date `count` working days after (or, when negative, before) `date`. The
 * start date itself is never counted, so adding one working day to a Friday
 * gives the next Monday. Zero returns the date unchanged.
 */
export function addWorkdays(
  date: CalendarDate,
  count: number,
  weekend: ReadonlySet<number>,
  holidays: ReadonlySet<number> = new Set(),
): CalendarDate {
  if (Math.abs(count) > MAX_WORKDAY_STEP) {
    throw new ToolError(s.tooManyWorkdays(formatNumber(MAX_WORKDAY_STEP)));
  }
  if (count !== 0 && weekend.size >= 7) throw new ToolError(s.noWorkdays);
  const step = count < 0 ? -1 : 1;
  let dayNumber = toDayNumber(date);
  let remaining = Math.abs(count);
  const lowest = toDayNumber({ year: MIN_YEAR, month: 1, day: 1 });
  const highest = toDayNumber({ year: MAX_YEAR, month: 12, day: 31 });
  while (remaining > 0) {
    dayNumber += step;
    if (dayNumber < lowest || dayNumber > highest) {
      throw new ToolError(s.yearRange(MIN_YEAR, MAX_YEAR));
    }
    if (isWorkday(dayNumber, weekend, holidays)) remaining -= 1;
  }
  return fromDayNumber(dayNumber);
}

export type DateTimeZone = 'local' | 'utc';

export type ParsedDateTime = {
  /** Milliseconds since the Unix epoch. */
  ms: number;
  hasTime: boolean;
  /** Where the zone came from: written in the text, or assumed from `zone`. */
  zoneSource: 'written' | 'assumed';
};

export type LocalClock = (fields: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}) => number;

/** The instant at which the device's clock shows the given fields. */
export const deviceClock: LocalClock = (f) => {
  const date = new Date(2000, 0, 1);
  // setFullYear, unlike the constructor, does not read years 0 to 99 as 1900 to 1999.
  date.setFullYear(f.year, f.month - 1, f.day);
  date.setHours(f.hour, f.minute, f.second, f.millisecond);
  return date.getTime();
};

const DATE_TIME_PATTERN =
  /^(\d{4})-(\d{1,2})-(\d{1,2})(?:(?:[Tt]|\s+)(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*(Z|z|UTC|GMT|[+-]\d{2}(?::?\d{2})?)?$/;

function parseOffset(text: string): number {
  if (/^(Z|z|UTC|GMT)$/.test(text)) return 0;
  const sign = text.startsWith('-') ? -1 : 1;
  const digits = text.slice(1).replace(':', '');
  const hours = Number(digits.slice(0, 2));
  const minutes = Number(digits.slice(2) || '0');
  if (hours > 18 || minutes > 59) throw new ToolError(s.noSuchOffset(text));
  return sign * (hours * 60 + minutes);
}

/**
 * Reads an ISO 8601 style date and time: 2026-03-14, 2026-03-14 09:30,
 * 2026-03-14T09:30:15.250Z, 2026-03-14T09:30+02:00. Text with no zone is read
 * in `zone`; "now" is the current instant.
 */
export function parseDateTime(
  input: string,
  zone: DateTimeZone = 'local',
  nowMs: number = Date.now(),
  clock: LocalClock = deviceClock,
): ParsedDateTime {
  const text = input.trim();
  if (!text) throw new ToolError(s.enterDateTime);
  if (/^now$/i.test(text)) return { ms: nowMs, hasTime: true, zoneSource: 'assumed' };
  const match = DATE_TIME_PATTERN.exec(text);
  if (!match) throw new ToolError(s.notADateTime(text), { detail: s.dateTimeHint });
  const [, y, mo, d, h, mi, sec, fraction, offset] = match;
  const date = checkedDate(Number(y), Number(mo), Number(d), text);
  const hour = Number(h ?? 0);
  const minute = Number(mi ?? 0);
  const second = Number(sec ?? 0);
  if (hour > 23 || minute > 59 || second > 59) {
    throw new ToolError(s.noSuchTime(text), { detail: s.noSuchTimeHint });
  }
  const millisecond = Number((fraction ?? '').padEnd(3, '0').slice(0, 3));
  const fields = { ...date, hour, minute, second, millisecond };
  const wallMs =
    toDayNumber(date) * DAY_MS + hour * 3_600_000 + minute * 60_000 + second * 1000 + millisecond;
  const hasTime = h !== undefined;
  if (offset !== undefined) {
    return { ms: wallMs - parseOffset(offset) * 60_000, hasTime, zoneSource: 'written' };
  }
  return { ms: zone === 'utc' ? wallMs : clock(fields), hasTime, zoneSource: 'assumed' };
}

/** One row of a month laid out as a calendar. */
export type MonthWeek = {
  /** Seven days of the month, in the order the week runs; null where a cell falls outside it. */
  days: (number | null)[];
  /** The ISO 8601 week number of the Monday in this row (which may lie in the next or previous month). */
  isoWeek: number;
};

/**
 * A month as calendar rows. `weekStart` is the ISO weekday the rows begin on:
 * 1 for Monday, 7 for Sunday, 6 for Saturday. Rows run from the week holding
 * the 1st to the week holding the last day, so a month spans four to six rows.
 */
export function monthGrid(year: number, month: number, weekStart = 1): MonthWeek[] {
  const first = toDayNumber({ year, month, day: 1 });
  const last = first + daysInMonth(year, month) - 1;
  const lead = (isoWeekday({ year, month, day: 1 }) - weekStart + 7) % 7;
  const mondayOffset = (1 - weekStart + 7) % 7;
  const weeks: MonthWeek[] = [];
  for (let rowStart = first - lead; rowStart <= last; rowStart += 7) {
    const days: (number | null)[] = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const dayNumber = rowStart + offset;
      days.push(dayNumber < first || dayNumber > last ? null : dayNumber - first + 1);
    }
    weeks.push({ days, isoWeek: isoWeek(fromDayNumber(rowStart + mondayOffset)).week });
  }
  return weeks;
}

/** A month's name in the reader's language: "March", or "Mar" with style 'short'. */
export function monthName(
  month: number,
  locale?: string,
  style: 'long' | 'short' = 'long',
): string {
  return new Intl.DateTimeFormat(locale, { month: style, timeZone: 'UTC' }).format(
    Date.UTC(2001, month - 1, 1),
  );
}

/**
 * The seven weekday names in the order a week starting on `weekStart` runs
 * (1 Monday … 7 Sunday), in the reader's language.
 */
export function weekdayNames(
  weekStart = 1,
  locale?: string,
  style: 'long' | 'short' | 'narrow' = 'short',
): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' });
  const names: string[] = [];
  // 2001-01-01 was a Monday, so day N of that month has ISO weekday N for N from 1 to 7.
  for (let offset = 0; offset < 7; offset += 1) {
    names.push(format.format(Date.UTC(2001, 0, ((weekStart - 1 + offset) % 7) + 1)));
  }
  return names;
}
