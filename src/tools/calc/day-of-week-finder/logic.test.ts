import { describe, expect, it } from 'vitest';
import type { ReadoutSection } from '@/lib/readout';
import { calculate, laterYears, occurrence } from './logic';
import type { Inputs } from './options';

const run = (date: string, weekStart: Inputs['weekStart'] = 'monday') =>
  calculate({ date, weekStart }, 'en-US');

const table = (sections: ReadoutSection[], index: number) => {
  const found = sections.filter((section) => section.kind === 'table')[index];
  return found?.kind === 'table' ? found : undefined;
};

describe('calculate', () => {
  it('names the weekday of known dates', () => {
    expect(run('1969-07-20').summary?.text).toBe('1969-07-20 is a Sunday.');
    expect(run('2000-01-01').summary?.text).toBe('2000-01-01 is a Saturday.');
    expect(run('1776/7/4').summary?.text).toBe('1776-07-04 is a Thursday.');
    expect(run('0001-01-01').summary?.text).toBe('0001-01-01 is a Monday.');
    expect(run('9999-12-31').summary?.text).toBe('9999-12-31 is a Friday.');
    expect(run('2024-02-29').summary?.text).toBe('2024-02-29 is a Thursday.');
  });

  it('says which occurrence of the weekday it is, and when it is the last', () => {
    const [stats] = run('1969-07-20').sections;
    expect(stats?.kind === 'stats' && stats.stats[1]).toEqual({
      label: 'In its month',
      value: 'The third Sunday of July',
      hint: undefined,
    });
    const [last] = run('2026-03-31').sections;
    expect(last?.kind === 'stats' && last.stats[1]?.value).toBe('The fifth Tuesday of March');
    expect(last?.kind === 'stats' && last.stats[1]?.hint).toBe(
      'It is also the last Tuesday of March.',
    );
    expect(last?.kind === 'stats' && last.stats[2]?.value).toBe('2');
  });

  it('lays out the month with the date marked and ISO weeks', () => {
    const month = table(run('2026-03-14').sections, 0);
    expect(month?.title).toBe('March 2026');
    expect(month?.columns).toEqual(['Week', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(month?.rows[0]).toEqual(['9', '', '', '', '', '', '', '1']);
    expect(month?.rows[2]).toEqual(['11', '9', '10', '11', '12', '13', '[14]', '15']);
    const sunday = table(run('2026-03-14', 'sunday').sections, 0);
    expect(sunday?.columns[1]).toBe('Sun');
    expect(sunday?.rows[0]).toEqual(['10', '1', '2', '3', '4', '5', '6', '7']);
    const saturday = table(run('2026-03-14', 'saturday').sections, 0);
    expect(saturday?.columns.slice(1, 3)).toEqual(['Sat', 'Sun']);
  });

  it('lists the details rows', () => {
    const rows = run('2024-12-31').sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      'Tuesday, December 31, 2024',
      '366 of 366',
      '2025-W01',
      '31 days',
      'Yes',
    ]);
  });

  it('lists the weekday in later years', () => {
    const later = table(run('1969-07-20').sections, 1);
    expect(later?.title).toBe('The same date in later years');
    expect(later?.rows).toEqual([
      ['1970', 'Monday'],
      ['1971', 'Tuesday'],
      ['1972', 'Thursday'],
      ['1973', 'Friday'],
      ['1974', 'Saturday'],
      ['1975', 'Sunday'],
    ]);
    const leap = table(run('2024-02-29').sections, 1);
    expect(leap?.title).toBe('29 February in later leap years');
    expect(leap?.rows.map((row) => row.join(' '))).toEqual([
      '2028 Tuesday',
      '2032 Sunday',
      '2036 Friday',
      '2040 Wednesday',
      '2044 Monday',
      '2048 Saturday',
    ]);
    expect(table(run('9999-12-31').sections, 1)).toBeUndefined();
  });

  it('refuses what is not a date, with the calendar engine’s messages', () => {
    expect(() => run('')).toThrow('Enter a date.');
    expect(() => run('   ')).toThrow('Enter a date.');
    expect(() => run('14/03/2026')).toThrow('is not a date this tool can read');
    expect(() => run('2023-02-29')).toThrow('is not a day in the calendar');
    expect(() => run('0000-01-01')).toThrow('Use a year from 1 to 9999.');
    expect(() => run('2026-03-14 🎂')).toThrow('is not a date this tool can read');
    expect(() => run('٢٠٢٦-٠٣-١٤')).toThrow('is not a date this tool can read');
    expect(() => run('9'.repeat(5000))).toThrow();
  });
});

describe('helpers', () => {
  it('counts occurrences at the boundaries', () => {
    expect(occurrence({ year: 2026, month: 2, day: 1 })).toEqual({ n: 1, last: false });
    expect(occurrence({ year: 2026, month: 2, day: 22 })).toEqual({ n: 4, last: true });
    expect(occurrence({ year: 2026, month: 2, day: 21 })).toEqual({ n: 3, last: false });
    expect(occurrence({ year: 2026, month: 1, day: 29 })).toEqual({ n: 5, last: true });
  });

  it('stops later years at 9999', () => {
    expect(laterYears({ year: 9996, month: 2, day: 29 })).toEqual([]);
    expect(laterYears({ year: 9997, month: 1, day: 1 }).map((d) => d.year)).toEqual([9998, 9999]);
  });
});
