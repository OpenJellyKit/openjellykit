import { describe, expect, it } from 'vitest';
import { monthGrid, monthName, weekdayNames } from './index';

const _ = null;

describe('monthGrid', () => {
  it('lays out March 2026 from Monday, with ISO weeks', () => {
    const weeks = monthGrid(2026, 3, 1);
    expect(weeks.map((week) => week.days)).toEqual([
      [_, _, _, _, _, _, 1],
      [2, 3, 4, 5, 6, 7, 8],
      [9, 10, 11, 12, 13, 14, 15],
      [16, 17, 18, 19, 20, 21, 22],
      [23, 24, 25, 26, 27, 28, 29],
      [30, 31, _, _, _, _, _],
    ]);
    expect(weeks.map((week) => week.isoWeek)).toEqual([9, 10, 11, 12, 13, 14]);
  });

  it('lays out from Sunday and from Saturday', () => {
    const sunday = monthGrid(2026, 3, 7);
    expect(sunday).toHaveLength(5);
    expect(sunday[0]?.days).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(sunday[4]?.days).toEqual([29, 30, 31, _, _, _, _]);
    // The Monday of the first Sunday row is 2 March, in ISO week 10.
    expect(sunday[0]?.isoWeek).toBe(10);
    const saturday = monthGrid(2026, 3, 6);
    expect(saturday[0]?.days).toEqual([_, 1, 2, 3, 4, 5, 6]);
    expect(saturday[0]?.isoWeek).toBe(10);
  });

  it('fits a February that starts on the first day of the week in four rows', () => {
    expect(monthGrid(2026, 2, 7)).toHaveLength(4);
    expect(monthGrid(2015, 2, 1)).toHaveLength(5);
    expect(monthGrid(2027, 2, 1)).toHaveLength(4);
    expect(
      monthGrid(2024, 2, 1)
        .flatMap((week) => week.days)
        .filter(Boolean),
    ).toHaveLength(29);
  });

  it('works at the edges of the supported years', () => {
    // 0001-01-01 was a Monday in the proleptic Gregorian calendar.
    expect(monthGrid(1, 1, 1)[0]).toEqual({ days: [1, 2, 3, 4, 5, 6, 7], isoWeek: 1 });
    expect(monthGrid(1, 1, 7)[0]?.days).toEqual([_, 1, 2, 3, 4, 5, 6]);
    const last = monthGrid(9999, 12, 1).at(-1);
    expect(last?.days.filter(Boolean).at(-1)).toBe(31);
  });

  it('labels the first row of January with the last week of the old year when it belongs there', () => {
    // 1 January 2021 was a Friday: its week is 2020-W53.
    expect(monthGrid(2021, 1, 1)[0]?.isoWeek).toBe(53);
  });
});

describe('names', () => {
  it('names months and weekdays in the reader’s language', () => {
    expect(monthName(3, 'en-US')).toBe('March');
    expect(monthName(12, 'en-US', 'short')).toBe('Dec');
    expect(monthName(1, 'de-DE')).toBe('Januar');
    expect(weekdayNames(1, 'en-US')).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(weekdayNames(7, 'en-US', 'long')[0]).toBe('Sunday');
    expect(weekdayNames(6, 'en-US', 'narrow')).toEqual(['S', 'S', 'M', 'T', 'W', 'T', 'F']);
  });
});
