import { describe, expect, it } from 'vitest';
import { formatDate, parseDate, toDayNumber } from '@/engines/calendar-date';
import { countryHolidays, easterSunday, nthWeekday, type Country } from './holidays';
import { calculate, holidayListText, parseHolidayList, workingDays } from './logic';
import type { Inputs } from './options';

const base: Inputs = {
  start: '2026-01-01',
  end: '2026-12-31',
  includeEnd: true,
  weekend: 'sat-sun',
  country: 'none',
  holidays: '',
};
const run = (patch: Partial<Inputs>) => workingDays({ ...base, ...patch });

const holidaysIn = (country: Country, year: number) =>
  countryHolidays(
    country,
    toDayNumber(parseDate(`${year}-01-01`)),
    toDayNumber(parseDate(`${year}-12-31`)),
  ).map((holiday) => `${formatDate(holiday.date)} ${holiday.name}`);

describe('holiday rules', () => {
  it('computes Easter Sunday', () => {
    const known: [number, string][] = [
      [1818, '1818-03-22'],
      [2000, '2000-04-23'],
      [2019, '2019-04-21'],
      [2024, '2024-03-31'],
      [2025, '2025-04-20'],
      [2026, '2026-04-05'],
      [2038, '2038-04-25'],
      [2285, '2285-03-22'],
    ];
    for (const [year, date] of known) expect(formatDate(easterSunday(year))).toBe(date);
  });

  it('finds the nth and last weekday of a month', () => {
    expect(formatDate(nthWeekday(2026, 1, 1, 3))).toBe('2026-01-19');
    expect(formatDate(nthWeekday(2026, 11, 4, 4))).toBe('2026-11-26');
    expect(formatDate(nthWeekday(2026, 5, 1, -1))).toBe('2026-05-25');
    expect(formatDate(nthWeekday(2026, 8, 1, -1))).toBe('2026-08-31');
    expect(formatDate(nthWeekday(2026, 6, 1, 1))).toBe('2026-06-01');
  });

  it('lists US federal holidays for 2026, with observed days', () => {
    expect(holidaysIn('us', 2026)).toEqual([
      '2026-01-01 New Year’s Day',
      '2026-01-19 Birthday of Martin Luther King, Jr.',
      '2026-02-16 Washington’s Birthday',
      '2026-05-25 Memorial Day',
      '2026-06-19 Juneteenth National Independence Day',
      '2026-07-03 Independence Day (observed)',
      '2026-09-07 Labor Day',
      '2026-10-12 Columbus Day',
      '2026-11-11 Veterans Day',
      '2026-11-26 Thanksgiving Day',
      '2026-12-25 Christmas Day',
    ]);
    // New Year's Day 2022 was a Saturday, observed on 31 December 2021.
    expect(holidaysIn('us', 2021)).toContain('2021-12-31 New Year’s Day (observed)');
    expect(holidaysIn('us', 2020)).not.toContain(expect.stringContaining('Juneteenth'));
  });

  it('lists bank holidays in England and Wales with substitute days', () => {
    expect(holidaysIn('gb', 2026)).toEqual([
      '2026-01-01 New Year’s Day',
      '2026-04-03 Good Friday',
      '2026-04-06 Easter Monday',
      '2026-05-04 Early May bank holiday',
      '2026-05-25 Spring bank holiday',
      '2026-08-31 Summer bank holiday',
      '2026-12-25 Christmas Day',
      '2026-12-28 Boxing Day (substitute day)',
    ]);
    expect(holidaysIn('gb', 2022).slice(-2)).toEqual([
      '2022-12-26 Boxing Day',
      '2022-12-27 Christmas Day (substitute day)',
    ]);
    expect(holidaysIn('gb', 2021).slice(-2)).toEqual([
      '2021-12-27 Christmas Day (substitute day)',
      '2021-12-28 Boxing Day (substitute day)',
    ]);
    expect(holidaysIn('gb', 2022)[0]).toBe('2022-01-03 New Year’s Day (substitute day)');
  });

  it('lists the German and French holidays', () => {
    expect(holidaysIn('de', 2026)).toEqual([
      '2026-01-01 New Year’s Day',
      '2026-04-03 Good Friday',
      '2026-04-06 Easter Monday',
      '2026-05-01 Labour Day',
      '2026-05-14 Ascension Day',
      '2026-05-25 Whit Monday',
      '2026-10-03 German Unity Day',
      '2026-12-25 Christmas Day',
      '2026-12-26 Second Day of Christmas',
    ]);
    expect(holidaysIn('fr', 2026)).toHaveLength(11);
    expect(holidaysIn('fr', 2026)).toContain('2026-05-14 Ascension Day');
  });

  it('survives the edges of the calendar', () => {
    expect(() => countryHolidays('us', toDayNumber(parseDate('0001-01-01')), 400)).not.toThrow();
    const last = toDayNumber(parseDate('9999-12-31'));
    expect(countryHolidays('gb', last - 400, last).length).toBeGreaterThan(0);
  });
});

describe('parseHolidayList', () => {
  it('reads dates with optional names and skips comments', () => {
    expect(
      parseHolidayList(
        '2026-12-24 Office closed\n\n# a comment\n  2026/12/31  \r\n20260102 🎉 Party',
      ),
    ).toEqual([
      { date: { year: 2026, month: 12, day: 24 }, name: 'Office closed' },
      { date: { year: 2026, month: 12, day: 31 }, name: '' },
      { date: { year: 2026, month: 1, day: 2 }, name: '🎉 Party' },
    ]);
    expect(parseHolidayList('')).toEqual([]);
  });

  it('names the line that is wrong', () => {
    expect(() => parseHolidayList('2026-12-24\nChristmas Eve')).toThrow(
      'Line 2 of the extra days off, “Christmas Eve”, does not start with a date.',
    );
    expect(() => parseHolidayList('2026-02-30')).toThrow('Line 1');
  });
});

describe('workingDays', () => {
  it('counts weekdays with and without the end date', () => {
    expect(run({})).toMatchObject({ workdays: 261, calendarDays: 365, weekendDays: 104 });
    expect(run({ start: '2026-03-16', end: '2026-03-20' }).workdays).toBe(5);
    expect(run({ start: '2026-03-16', end: '2026-03-20', includeEnd: false }).workdays).toBe(4);
    expect(run({ start: '2026-03-14', end: '2026-03-15' }).workdays).toBe(0);
  });

  it('takes out public holidays and the person’s own days', () => {
    expect(run({ country: 'us' })).toMatchObject({ workdays: 250, holidaysOff: 11 });
    expect(run({ country: 'gb' }).workdays).toBe(253);
    const own = run({
      country: 'us',
      holidays: '2026-12-24 Eve\n2026-12-25 Duplicate\n2026-03-14',
    });
    expect(own).toMatchObject({ workdays: 249, holidaysOff: 12 });
    expect(own.holidays.find((h) => h.name === 'Duplicate')).toBeDefined();
    expect(own.holidays.find((h) => h.day === toDayNumber(parseDate('2026-03-14')))).toMatchObject({
      onWeekend: true,
    });
  });

  it('ignores days off outside the period', () => {
    expect(run({ start: '2026-03-16', end: '2026-03-20', holidays: '2025-03-17' }).workdays).toBe(
      5,
    );
  });

  it('handles reversed dates and other weekends', () => {
    expect(run({ start: '2026-12-31', end: '2026-01-01' })).toMatchObject({
      backwards: true,
      workdays: 261,
    });
    expect(run({ weekend: 'none' }).workdays).toBe(365);
    expect(run({ weekend: 'fri-sat', start: '2026-03-15', end: '2026-03-21' }).workdays).toBe(5);
  });

  it('copes with a period of several thousand years', () => {
    const result = run({ start: '0001-01-01', end: '9999-12-31', country: 'de' });
    expect(result.calendarDays).toBe(3_652_059);
    expect(result.workdays).toBeGreaterThan(2_500_000);
  });

  it('reports bad input', () => {
    expect(() => run({ start: '' })).toThrow('Enter a date.');
    expect(() => run({ holidays: 'tomorrow' })).toThrow('Line 1');
  });
});

describe('holidayListText', () => {
  it('writes the country’s holidays followed by the existing list', () => {
    const text = holidayListText({
      ...base,
      start: '2026-12-01',
      country: 'gb',
      holidays: '2026-12-24 Eve',
    });
    expect(text).toBe(
      '2026-12-25 Christmas Day\n2026-12-28 Boxing Day (substitute day)\n2026-12-24 Eve',
    );
  });

  it('gives nothing when there is nothing to copy or it would not fit', () => {
    expect(holidayListText(base)).toBeUndefined();
    expect(holidayListText({ ...base, country: 'us', start: 'x' })).toBeUndefined();
    expect(
      holidayListText({ ...base, country: 'us', start: '2026-03-02', end: '2026-03-06' }),
    ).toBeUndefined();
    expect(holidayListText({ ...base, country: 'us', start: '1000-01-01' })).toBeUndefined();
  });
});

describe('calculate', () => {
  it('summarises and lists the holidays', () => {
    const readout = calculate(
      { ...base, country: 'us', start: '2026-07-01', end: '2026-07-10' },
      'en-US',
    );
    expect(readout.summary?.text).toBe(
      '7 working days from Wednesday, July 1, 2026 to Friday, July 10, 2026.',
    );
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['2026-07-03', 'Friday', 'Independence Day (observed)', 'Day off'],
    ]);
  });

  it('caps the table and says so', () => {
    // 1,100 rule dates, less five years (1902, 1913, 1975, 1986, 1997) when Ascension
    // Day fell on 1 or 8 May and the two holidays share a day.
    const readout = calculate({ ...base, country: 'fr', start: '1900-01-01', end: '1999-12-31' });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(300);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'Showing the first 300 of 1,095 holidays in this period.',
    });
  });
});
