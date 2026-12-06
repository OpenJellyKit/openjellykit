/*
 * Public holiday rules, written as rules rather than as lists of dates so they
 * cover any year. Each country keeps today's rules; the copy says so.
 */
import {
  addDays,
  daysInMonth,
  isoWeekday,
  toDayNumber,
  type CalendarDate,
} from '@/engines/calendar-date';
import { isToolError } from '@/lib/errors';
import { s } from './strings';

export type Country = 'us' | 'gb' | 'de' | 'fr';

export type Holiday = { date: CalendarDate; name: string };

/** Easter Sunday in the Gregorian calendar (the anonymous Gregorian computus). */
export function easterSunday(year: number): CalendarDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { year, month, day };
}

/** The nth given weekday (1 = Monday) of a month; n = -1 is the last one. */
export function nthWeekday(year: number, month: number, weekday: number, n: number): CalendarDate {
  if (n > 0) {
    const first: CalendarDate = { year, month, day: 1 };
    const shift = (weekday - isoWeekday(first) + 7) % 7;
    return { year, month, day: 1 + shift + (n - 1) * 7 };
  }
  const last: CalendarDate = { year, month, day: daysInMonth(year, month) };
  const back = (isoWeekday(last) - weekday + 7) % 7;
  return { year, month, day: last.day - back };
}

const on = (year: number, month: number, day: number): CalendarDate => ({ year, month, day });
const isWeekend = (date: CalendarDate) => isoWeekday(date) >= 6;

/** US federal rule: Saturday is observed on the Friday before, Sunday on the Monday after. */
function usObserved(holiday: Holiday): Holiday {
  const weekday = isoWeekday(holiday.date);
  if (weekday === 6) return { date: addDays(holiday.date, -1), name: s.observed(holiday.name) };
  if (weekday === 7) return { date: addDays(holiday.date, 1), name: s.observed(holiday.name) };
  return holiday;
}

/**
 * UK rule: a holiday on a weekend moves to the next weekday that is not
 * already a holiday, so Christmas and Boxing Day never land on the same day.
 */
function ukSubstitutes(holidays: Holiday[]): Holiday[] {
  const taken = new Set(holidays.filter((h) => !isWeekend(h.date)).map((h) => toDayNumber(h.date)));
  return holidays.map((holiday) => {
    if (!isWeekend(holiday.date)) return holiday;
    let date = holiday.date;
    while (isWeekend(date) || taken.has(toDayNumber(date))) date = addDays(date, 1);
    taken.add(toDayNumber(date));
    return { date, name: s.substitute(holiday.name) };
  });
}

function usHolidays(year: number): Holiday[] {
  const list: Holiday[] = [
    { date: on(year, 1, 1), name: s.newYear },
    { date: nthWeekday(year, 2, 1, 3), name: s.washington },
    { date: nthWeekday(year, 5, 1, -1), name: s.memorial },
    { date: on(year, 7, 4), name: s.independence },
    { date: nthWeekday(year, 9, 1, 1), name: s.labor },
    { date: nthWeekday(year, 10, 1, 2), name: s.columbus },
    { date: on(year, 11, 11), name: s.veterans },
    { date: nthWeekday(year, 11, 4, 4), name: s.thanksgiving },
    { date: on(year, 12, 25), name: s.christmas },
  ];
  if (year >= 1986) list.push({ date: nthWeekday(year, 1, 1, 3), name: s.mlk });
  if (year >= 2021) list.push({ date: on(year, 6, 19), name: s.juneteenth });
  return list.map(usObserved);
}

function gbHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  return ukSubstitutes([
    { date: on(year, 1, 1), name: s.newYear },
    { date: addDays(easter, -2), name: s.goodFriday },
    { date: addDays(easter, 1), name: s.easterMonday },
    { date: nthWeekday(year, 5, 1, 1), name: s.earlyMay },
    { date: nthWeekday(year, 5, 1, -1), name: s.springBank },
    { date: nthWeekday(year, 8, 1, -1), name: s.summerBank },
    { date: on(year, 12, 25), name: s.christmas },
    { date: on(year, 12, 26), name: s.boxingDay },
  ]);
}

function deHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  const list: Holiday[] = [
    { date: on(year, 1, 1), name: s.newYear },
    { date: addDays(easter, -2), name: s.goodFriday },
    { date: addDays(easter, 1), name: s.easterMonday },
    { date: on(year, 5, 1), name: s.labourDay },
    { date: addDays(easter, 39), name: s.ascension },
    { date: addDays(easter, 50), name: s.whitMonday },
    { date: on(year, 12, 25), name: s.christmas },
    { date: on(year, 12, 26), name: s.secondChristmas },
  ];
  if (year >= 1990) list.push({ date: on(year, 10, 3), name: s.germanUnity });
  return list;
}

function frHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  return [
    { date: on(year, 1, 1), name: s.newYear },
    { date: addDays(easter, 1), name: s.easterMonday },
    { date: on(year, 5, 1), name: s.labourDay },
    { date: on(year, 5, 8), name: s.victory },
    { date: addDays(easter, 39), name: s.ascension },
    { date: addDays(easter, 50), name: s.whitMonday },
    { date: on(year, 7, 14), name: s.bastille },
    { date: on(year, 8, 15), name: s.assumption },
    { date: on(year, 11, 1), name: s.allSaints },
    { date: on(year, 11, 11), name: s.armistice },
    { date: on(year, 12, 25), name: s.christmas },
  ];
}

const RULES: Record<Country, (year: number) => Holiday[]> = {
  us: usHolidays,
  gb: gbHolidays,
  de: deHolidays,
  fr: frHolidays,
};

/**
 * Every holiday of a country whose date (after any move to a weekday) falls
 * between the two day numbers, both included, in date order.
 */
export function countryHolidays(country: Country, first: number, last: number): Holiday[] {
  const out: Holiday[] = [];
  const firstYear = Math.max(1, yearOf(first) - 1);
  const lastYear = Math.min(9999, yearOf(last) + 1);
  for (let year = firstYear; year <= lastYear; year += 1) {
    for (const holiday of safeRules(country, year)) {
      const day = toDayNumber(holiday.date);
      if (day >= first && day <= last) out.push(holiday);
    }
  }
  return out.sort((a, b) => toDayNumber(a.date) - toDayNumber(b.date));
}

function safeRules(country: Country, year: number): Holiday[] {
  // A move to a weekday can step outside years 1 to 9999; such a year is skipped.
  try {
    return RULES[country](year);
  } catch (error) {
    if (isToolError(error)) return [];
    throw error;
  }
}

function yearOf(dayNumber: number): number {
  // Close enough to pick the years to generate; one year either side is added.
  return Math.floor(1970 + dayNumber / 365.2425);
}
