import {
  dayOfYear,
  formatDate,
  formatIsoWeek,
  formatOrdinalDate,
  isLeapYear,
  isoWeek,
  localDate,
  longDate,
  toDayNumber,
  weekdayName,
  weeksInIsoYear,
  type CalendarDate,
} from '@/engines/calendar-date';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

/*
 * Today's date as the device's clock and time zone see it, written every common way. Nothing
 * is fetched: the date is only as right as the device clock, and the page says so.
 */

export type TodayFacts = {
  date: CalendarDate;
  weekday: string;
  month: string;
  longUs: string;
  longUk: string;
  numericUs: string;
  numericUk: string;
  iso: string;
  isoWeekDate: string;
  ordinalDate: string;
  /** The date in full in the reader's own language and order. */
  local: string;
  week: number;
  weekYear: number;
  weeksInWeekYear: number;
  dayOfYear: number;
  daysInYear: number;
  /** Whole days after today until the year ends. */
  daysLeft: number;
  leapYear: boolean;
  timeZone: string;
};

export type FactOptions = { locale?: string; timeZone?: string };

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** The English month name, whatever the reader's language, for the US and UK forms. */
function monthName(date: CalendarDate): string {
  return new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(
    Date.UTC(2000, date.month - 1, 1),
  );
}

/** The time zone the device is set to, or an empty string where the browser does not say. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

/** Every fact this tool shows about one calendar date. */
export function dateFacts(date: CalendarDate, options: FactOptions = {}): TodayFacts {
  const weekday = weekdayName(date, 'en-US');
  const month = monthName(date);
  const year = pad(date.year, 4);
  const week = isoWeek(date);
  const leapYear = isLeapYear(date.year);
  const daysInYear = leapYear ? 366 : 365;
  const ordinal = dayOfYear(date);
  return {
    date,
    weekday,
    month,
    longUs: s.longUs(weekday, month, date.day, year),
    longUk: s.longUk(weekday, month, date.day, year),
    numericUs: s.numericUs(pad(date.month), pad(date.day), year),
    numericUk: s.numericUk(pad(date.day), pad(date.month), year),
    iso: formatDate(date),
    isoWeekDate: formatIsoWeek(date),
    ordinalDate: formatOrdinalDate(date),
    local: longDate(date, options.locale),
    week: week.week,
    weekYear: week.weekYear,
    weeksInWeekYear: weeksInIsoYear(week.weekYear),
    dayOfYear: ordinal,
    daysInYear,
    daysLeft: daysInYear - ordinal,
    leapYear,
    timeZone: options.timeZone ?? '',
  };
}

/** The facts for the day the device's clock is on at `nowMs`. */
export function todayFacts(nowMs: number = Date.now(), options: FactOptions = {}): TodayFacts {
  return dateFacts(localDate(nowMs), { timeZone: deviceTimeZone(), ...options });
}

/** Milliseconds from `nowMs` until the device's clock reaches the next day. */
export function msUntilNextDay(nowMs: number = Date.now()): number {
  const now = new Date(nowMs);
  // The Date constructor finds local midnight itself, daylight-saving changes included.
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(0, next.getTime() - nowMs);
}

/** A key that changes when the device's day or its time zone does. */
export function dayKey(nowMs: number = Date.now(), timeZone: string = deviceTimeZone()): string {
  return `${toDayNumber(localDate(nowMs))}|${timeZone}`;
}

export function todayReadout(facts: TodayFacts): Readout {
  return {
    summary: { tone: 'info', text: s.todayIs(facts.longUs) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.today, value: facts.longUs },
          {
            label: s.isoWeek,
            value: String(facts.week),
            hint: s.weekOf(facts.weeksInWeekYear, facts.weekYear),
          },
          { label: s.dayOfYear, value: String(facts.dayOfYear), hint: s.dayOf(facts.daysInYear) },
          {
            label: s.daysLeft,
            value: String(facts.daysLeft),
            hint: s.daysLeftHint(facts.date.year),
          },
        ],
      },
      {
        kind: 'rows',
        title: s.formats,
        rows: [
          { label: s.longUsLabel, value: facts.longUs, copy: true },
          { label: s.longUkLabel, value: facts.longUk, copy: true },
          { label: s.numericUsLabel, value: facts.numericUs, mono: true, copy: true },
          { label: s.numericUkLabel, value: facts.numericUk, mono: true, copy: true },
          { label: s.isoLabel, value: facts.iso, mono: true, copy: true },
          { label: s.localLabel, value: facts.local, copy: true, hint: s.localHint },
        ],
      },
      {
        kind: 'rows',
        title: s.details,
        rows: [
          { label: s.weekdayLabel, value: facts.weekday, copy: true },
          { label: s.isoWeekLabel, value: String(facts.week), mono: true, copy: true },
          { label: s.isoWeekDateLabel, value: facts.isoWeekDate, mono: true, copy: true },
          { label: s.dayOfYearLabel, value: String(facts.dayOfYear), mono: true, copy: true },
          { label: s.ordinalLabel, value: facts.ordinalDate, mono: true, copy: true },
          { label: s.daysLeftLabel, value: String(facts.daysLeft), mono: true, copy: true },
          { label: s.leapYearLabel, value: facts.leapYear ? s.yes : s.no },
        ],
      },
      {
        kind: 'note',
        tone: 'info',
        text: facts.timeZone ? s.fromDeviceIn(facts.timeZone) : s.fromDevice,
      },
    ],
  };
}
