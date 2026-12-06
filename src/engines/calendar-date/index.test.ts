import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  addWorkdays,
  addYears,
  countWorkdays,
  dateFromDayNumber,
  dayOfYear,
  diffCalendar,
  formatDate,
  formatIsoWeek,
  formatOrdinalDate,
  fromDayNumber,
  isoWeek,
  isoWeekday,
  longDate,
  parseDate,
  parseDateTime,
  toDayNumber,
  weekdayName,
  weekendDays,
  weeksInIsoYear,
  type LocalClock,
} from './index';

const d = (text: string) => parseDate(text);

describe('day numbers', () => {
  it('matches the Unix epoch and known dates', () => {
    expect(toDayNumber({ year: 1970, month: 1, day: 1 })).toBe(0);
    expect(toDayNumber({ year: 2000, month: 1, day: 1 })).toBe(10_957);
    expect(toDayNumber({ year: 1969, month: 12, day: 31 })).toBe(-1);
  });

  it('agrees with Date.UTC for every day across four centuries', () => {
    for (let n = toDayNumber(d('1800-01-01')); n < toDayNumber(d('2200-01-01')); n += 1) {
      const date = fromDayNumber(n);
      const utc = new Date(n * 86_400_000);
      expect([date.year, date.month, date.day]).toEqual([
        utc.getUTCFullYear(),
        utc.getUTCMonth() + 1,
        utc.getUTCDate(),
      ]);
    }
  });

  it('round-trips the first and last supported days', () => {
    for (const text of ['0001-01-01', '9999-12-31', '2000-02-29', '1900-02-28']) {
      expect(formatDate(fromDayNumber(toDayNumber(d(text))))).toBe(text);
    }
  });

  it('refuses a day number outside the supported years', () => {
    expect(() => dateFromDayNumber(toDayNumber(d('9999-12-31')) + 1)).toThrow(
      'Use a year from 1 to 9999.',
    );
  });
});

describe('parseDate', () => {
  it('reads year-first dates with any common separator', () => {
    expect(d('2026-03-14')).toEqual({ year: 2026, month: 3, day: 14 });
    expect(d(' 2026/3/4 ')).toEqual({ year: 2026, month: 3, day: 4 });
    expect(d('2026.03.14')).toEqual({ year: 2026, month: 3, day: 14 });
    expect(d('20260314')).toEqual({ year: 2026, month: 3, day: 14 });
  });

  it('explains every failure', () => {
    expect(() => d('')).toThrow('Enter a date.');
    expect(() => d('   ')).toThrow('Enter a date.');
    expect(() => d('14/03/2026')).toThrow('“14/03/2026” is not a date this tool can read.');
    expect(() => d('2026-03/14')).toThrow('is not a date this tool can read');
    expect(() => d('２０２６-03-14')).toThrow('is not a date this tool can read');
    expect(() => d('2026-02-29')).toThrow('“2026-02-29” is not a day in the calendar.');
    expect(() => d('2026-13-01')).toThrow('is not a day in the calendar');
    expect(() => d('2026-00-10')).toThrow('is not a day in the calendar');
    expect(() => d('0000-01-01')).toThrow('Use a year from 1 to 9999.');
  });

  it('gives the month length as detail', () => {
    try {
      d('2023-02-29');
    } catch (error) {
      expect((error as { detail?: string }).detail).toBe('Month 2 of that year has 28 days.');
    }
    expect(d('2024-02-29').day).toBe(29);
    expect(() => d('1900-02-29')).toThrow('not a day');
    expect(d('2000-02-29').day).toBe(29);
  });
});

describe('weekdays and weeks', () => {
  it('names known weekdays', () => {
    expect(isoWeekday(d('1970-01-01'))).toBe(4);
    expect(isoWeekday(d('2000-01-01'))).toBe(6);
    expect(isoWeekday(d('2026-03-14'))).toBe(6);
    expect(isoWeekday(d('2026-03-15'))).toBe(7);
    expect(isoWeekday(d('0001-01-01'))).toBe(1);
  });

  it('gives ISO weeks at year boundaries', () => {
    expect(isoWeek(d('2021-01-03'))).toEqual({ weekYear: 2020, week: 53, weekday: 7 });
    expect(isoWeek(d('2021-01-04'))).toEqual({ weekYear: 2021, week: 1, weekday: 1 });
    expect(isoWeek(d('2024-12-30'))).toEqual({ weekYear: 2025, week: 1, weekday: 1 });
    expect(isoWeek(d('2026-01-01'))).toEqual({ weekYear: 2026, week: 1, weekday: 4 });
    expect(isoWeek(d('2026-12-31'))).toEqual({ weekYear: 2026, week: 53, weekday: 4 });
    expect(isoWeek(d('2008-12-29'))).toEqual({ weekYear: 2009, week: 1, weekday: 1 });
  });

  it('counts weeks in ISO years', () => {
    expect(weeksInIsoYear(2020)).toBe(53);
    expect(weeksInIsoYear(2021)).toBe(52);
    expect(weeksInIsoYear(2026)).toBe(53);
    expect(weeksInIsoYear(2027)).toBe(52);
  });

  it('numbers days of the year', () => {
    expect(dayOfYear(d('2026-01-01'))).toBe(1);
    expect(dayOfYear(d('2026-12-31'))).toBe(365);
    expect(dayOfYear(d('2024-12-31'))).toBe(366);
    expect(dayOfYear(d('2024-03-01'))).toBe(61);
  });

  it('writes the long date in the requested language', () => {
    expect(longDate(d('2026-03-14'), 'en-US')).toBe('Saturday, March 14, 2026');
    expect(longDate(d('0050-06-01'), 'en-US')).toContain('50');
    expect(weekdayName(d('2026-03-14'), 'en-US')).toBe('Saturday');
    expect(weekdayName(d('2026-03-14'), 'de')).toBe('Samstag');
  });

  it('writes ISO week and ordinal dates', () => {
    expect(formatIsoWeek(d('2026-03-14'))).toBe('2026-W11-6');
    expect(formatIsoWeek(d('2021-01-03'), false)).toBe('2020-W53');
    expect(formatIsoWeek(d('0001-01-01'))).toBe('0001-W01-1');
    expect(formatOrdinalDate(d('2026-03-14'))).toBe('2026-073');
    expect(formatOrdinalDate(d('2024-12-31'))).toBe('2024-366');
  });
});

describe('adding', () => {
  it('adds days, months and years', () => {
    expect(formatDate(addDays(d('2026-02-27'), 2))).toBe('2026-03-01');
    expect(formatDate(addDays(d('2024-02-27'), 2))).toBe('2024-02-29');
    expect(formatDate(addDays(d('2026-01-01'), -1))).toBe('2025-12-31');
    expect(formatDate(addMonths(d('2026-01-31'), 1))).toBe('2026-02-28');
    expect(formatDate(addMonths(d('2024-01-31'), 1))).toBe('2024-02-29');
    expect(formatDate(addMonths(d('2026-03-31'), -1))).toBe('2026-02-28');
    expect(formatDate(addMonths(d('2026-01-15'), -13))).toBe('2024-12-15');
    expect(formatDate(addYears(d('2024-02-29'), 1))).toBe('2025-02-28');
    expect(formatDate(addYears(d('2024-02-29'), 4))).toBe('2028-02-29');
  });

  it('refuses to leave the supported years', () => {
    expect(() => addDays(d('9999-12-31'), 1)).toThrow('Use a year from 1 to 9999.');
    expect(() => addMonths(d('0001-01-15'), -1)).toThrow('Use a year from 1 to 9999.');
    expect(() => addYears(d('9000-01-01'), 1000)).toThrow('Use a year from 1 to 9999.');
  });
});

describe('diffCalendar', () => {
  const diff = (a: string, b: string) => diffCalendar(d(a), d(b));

  it('splits spans into years, months and days', () => {
    expect(diff('2026-01-01', '2026-12-31')).toMatchObject({
      sign: 1,
      years: 0,
      months: 11,
      days: 30,
      totalDays: 364,
    });
    expect(diff('2000-02-29', '2026-03-14')).toMatchObject({ years: 26, months: 0, days: 14 });
    expect(diff('2026-01-31', '2026-02-28')).toMatchObject({ months: 1, days: 0 });
    expect(diff('2026-01-31', '2026-03-01')).toMatchObject({ months: 1, days: 1 });
    expect(diff('2026-03-14', '2026-03-14')).toMatchObject({ sign: 1, totalMonths: 0, days: 0 });
  });

  it('reports a backwards span with a negative sign and the same size', () => {
    const forward = diff('2020-05-10', '2026-03-14');
    const backward = diff('2026-03-14', '2020-05-10');
    expect(backward.sign).toBe(-1);
    expect({ ...backward, sign: 1 }).toEqual(forward);
  });

  it('always rebuilds the end date from its parts', () => {
    const starts = ['2024-01-31', '2023-02-28', '2024-02-29', '2019-12-31', '2026-08-30'];
    for (const start of starts) {
      for (let offset = 0; offset < 800; offset += 7) {
        const from = d(start);
        const to = addDays(from, offset);
        const result = diffCalendar(from, to);
        expect(formatDate(addDays(addMonths(from, result.totalMonths), result.days))).toBe(
          formatDate(to),
        );
        expect(result.totalDays).toBe(offset);
      }
    }
  });
});

describe('working days', () => {
  const weekdays = weekendDays('sat-sun');
  const brute = (first: number, last: number, weekend: ReadonlySet<number>, holidays: number[]) => {
    let count = 0;
    for (let n = first; n <= last; n += 1) {
      if (!weekend.has(isoWeekday(fromDayNumber(n))) && !holidays.includes(n)) count += 1;
    }
    return count;
  };

  it('counts January 2026', () => {
    const result = countWorkdays(
      toDayNumber(d('2026-01-01')),
      toDayNumber(d('2026-01-31')),
      weekdays,
    );
    expect(result).toEqual({ workdays: 22, calendarDays: 31, weekendDays: 9, holidays: 0 });
  });

  it('does not count a holiday on a weekend twice', () => {
    const holidays = new Set([toDayNumber(d('2026-01-01')), toDayNumber(d('2026-01-03'))]);
    const result = countWorkdays(
      toDayNumber(d('2026-01-01')),
      toDayNumber(d('2026-01-31')),
      weekdays,
      holidays,
    );
    expect(result).toMatchObject({ workdays: 21, holidays: 1 });
  });

  it('agrees with counting day by day for every weekend pattern', () => {
    const holidays = [10, 11, 15, 400, 401];
    for (const pattern of ['sat-sun', 'fri-sat', 'sun', 'none'] as const) {
      const weekend = weekendDays(pattern);
      for (let first = -3; first < 11; first += 1) {
        for (const length of [0, 1, 5, 6, 7, 8, 13, 400]) {
          expect(countWorkdays(first, first + length, weekend, new Set(holidays)).workdays).toBe(
            brute(first, first + length, weekend, holidays),
          );
        }
      }
    }
  });

  it('returns nothing for a reversed range', () => {
    expect(countWorkdays(10, 9, weekdays).calendarDays).toBe(0);
  });

  it('adds and subtracts working days', () => {
    const friday = d('2026-03-13');
    expect(formatDate(addWorkdays(friday, 1, weekdays))).toBe('2026-03-16');
    expect(formatDate(addWorkdays(friday, 5, weekdays))).toBe('2026-03-20');
    expect(formatDate(addWorkdays(d('2026-03-16'), -1, weekdays))).toBe('2026-03-13');
    expect(formatDate(addWorkdays(d('2026-03-14'), 0, weekdays))).toBe('2026-03-14');
    const holiday = new Set([toDayNumber(d('2026-03-16'))]);
    expect(formatDate(addWorkdays(friday, 1, weekdays, holiday))).toBe('2026-03-17');
    expect(formatDate(addWorkdays(friday, 1, weekendDays('fri-sat')))).toBe('2026-03-15');
  });

  it('refuses impossible steps', () => {
    const all: ReadonlySet<number> = new Set([1, 2, 3, 4, 5, 6, 7]);
    expect(() => addWorkdays(d('2026-03-13'), 1, all)).toThrow('Every day of the week');
    expect(() => addWorkdays(d('2026-03-13'), 100_001, weekdays)).toThrow(
      'Use at most 100,000 working days.',
    );
    expect(() => addWorkdays(d('9999-12-30'), 3, weekdays)).toThrow('Use a year from 1 to 9999.');
  });
});

describe('parseDateTime', () => {
  const fixedClock = (f: Parameters<LocalClock>[0]) =>
    toDayNumber(f) * 86_400_000 + (f.hour - 2) * 3_600_000 + f.minute * 60_000;

  it('reads ISO dates and times', () => {
    expect(parseDateTime('2026-03-14T09:30:00Z').ms).toBe(Date.UTC(2026, 2, 14, 9, 30));
    expect(parseDateTime('2026-03-14t09:30z').ms).toBe(Date.UTC(2026, 2, 14, 9, 30));
    expect(parseDateTime('2026-03-14 09:30:15.25+02:00').ms).toBe(
      Date.UTC(2026, 2, 14, 7, 30, 15, 250),
    );
    expect(parseDateTime('2026-03-14T09:30-0530').ms).toBe(Date.UTC(2026, 2, 14, 15, 0));
    expect(parseDateTime('2026-03-14 UTC').ms).toBe(Date.UTC(2026, 2, 14));
    expect(parseDateTime('2026-03-14T09:30', 'utc')).toEqual({
      ms: Date.UTC(2026, 2, 14, 9, 30),
      hasTime: true,
      zoneSource: 'assumed',
    });
    expect(parseDateTime('2026-03-14', 'utc').hasTime).toBe(false);
  });

  it('reads text with no zone on the given clock', () => {
    expect(parseDateTime('2026-03-14T09:30', 'local', 0, fixedClock).ms).toBe(
      Date.UTC(2026, 2, 14, 7, 30),
    );
    const local = new Date(2026, 2, 14, 9, 30).getTime();
    expect(parseDateTime('2026-03-14 09:30').ms).toBe(local);
  });

  it('keeps early years as written', () => {
    const ms = parseDateTime('0050-01-01T00:00Z').ms;
    expect(new Date(ms).getUTCFullYear()).toBe(50);
    expect(new Date(parseDateTime('0050-01-01T00:00').ms).getFullYear()).toBe(50);
  });

  it('reads now', () => {
    expect(parseDateTime(' NOW ', 'utc', 1234).ms).toBe(1234);
  });

  it('explains every failure', () => {
    expect(() => parseDateTime('')).toThrow('Enter a date, or a date and time.');
    expect(() => parseDateTime('tomorrow')).toThrow('is not a date and time this tool can read');
    expect(() => parseDateTime('2026-03-14T24:00')).toThrow('is not a time of day');
    expect(() => parseDateTime('2026-03-14T23:60')).toThrow('is not a time of day');
    expect(() => parseDateTime('2026-03-14T10:00+19:00')).toThrow('is not a UTC offset');
    expect(() => parseDateTime('2026-02-30')).toThrow('is not a day in the calendar');
    expect(() => parseDateTime('2026-03-14 09:30 🕘')).toThrow('this tool can read');
  });
});
