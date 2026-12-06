import { describe, expect, it } from 'vitest';
import { formatDate, parseDate } from '@/engines/calendar-date';
import { defaultValues } from '@/lib/fields';
import { calculate, pregnancy, trimester } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);
const today = parseDate('2024-04-01');
const due = (inputs: Partial<Inputs>) => formatDate(pregnancy({ ...base, ...inputs }, today).due);

describe('pregnancy', () => {
  it('adds 280 days to the last period', () => {
    expect(due({ date: '2024-01-01' })).toBe('2024-10-07');
    // Independent check with the platform's own calendar arithmetic.
    const expected = new Date(Date.UTC(2026, 4, 20) + 280 * 86_400_000).toISOString().slice(0, 10);
    expect(due({ date: '2026-05-20' })).toBe(expected);
  });

  it('moves the date for a cycle longer or shorter than 28 days', () => {
    expect(due({ date: '2024-01-01', cycleLength: 35 })).toBe('2024-10-14');
    expect(due({ date: '2024-01-01', cycleLength: 21 })).toBe('2024-09-30');
  });

  it('gives the same date from conception or an IVF transfer', () => {
    expect(due({ method: 'conception', date: '2024-01-15' })).toBe('2024-10-07');
    expect(due({ method: 'ivf3', date: '2024-01-18' })).toBe('2024-10-07');
    expect(due({ method: 'ivf5', date: '2024-01-20' })).toBe('2024-10-07');
    // Cycle length only applies to the last-period method.
    expect(due({ method: 'conception', date: '2024-01-15', cycleLength: 40 })).toBe('2024-10-07');
  });

  it('counts across a leap day and a year end', () => {
    expect(due({ date: '2023-06-01' })).toBe('2024-03-07');
    expect(due({ date: '2022-06-01' })).toBe('2023-03-08');
  });

  it('measures progress and trimesters', () => {
    const p = pregnancy({ ...base, date: '2024-01-01' }, today);
    expect(p.elapsedDays).toBe(91);
    expect(trimester(97)).toBe(1);
    expect(trimester(98)).toBe(2);
    expect(trimester(195)).toBe(2);
    expect(trimester(196)).toBe(3);
  });

  it('refuses dates it cannot use', () => {
    expect(() => due({ date: '' })).toThrow('Enter a date.');
    expect(() => due({ date: '01/02/2024' })).toThrow('is not a date');
    expect(() => due({ date: '2024-02-30' })).toThrow('is not a day in the calendar');
    expect(() => due({ date: '1850-01-01' })).toThrow('Use a date from the year 1900 to 2200.');
    expect(() => due({ date: '9999-12-31' })).toThrow('Use a date from the year 1900 to 2200.');
    expect(() => due({ date: '2024-01-01', cycleLength: 60 })).toThrow(
      'Cycle length must be from 20 to 45 days.',
    );
    expect(() => due({ date: '2024-01-01', asOf: 'tomorrow' })).toThrow('is not a date');
  });
});

describe('calculate', () => {
  const stats = (inputs: Partial<Inputs>, on = today) => {
    const section = calculate({ ...base, ...inputs }, on, 'en-GB').sections[0];
    return section?.kind === 'stats' ? section.stats : [];
  };

  it('states the due date in full', () => {
    // Whether a comma follows the weekday depends on the ICU version.
    expect(calculate({ ...base, date: '2024-01-01' }, today, 'en-GB').summary?.text).toMatch(
      /^Estimated due date: Monday,? 7 October 2024\.$/,
    );
  });

  it('shows weeks and days, trimester and days to go', () => {
    expect(stats({ date: '2024-01-01' }).map((stat) => stat.value)).toEqual([
      '2024-10-07',
      '13 weeks, 0 days',
      'First',
      '189 days',
    ]);
    expect(stats({ date: '2024-01-01', asOf: '2024-10-08' }).at(-1)?.value).toBe('1 day past');
    expect(stats({ date: '2024-01-01', asOf: '2024-10-07' }).at(-1)?.value).toBe('Due today');
    expect(stats({ date: '2024-01-01', asOf: '2024-01-09' })[1]?.value).toBe('1 week, 1 day');
  });

  it('leaves out progress before the start and long after it', () => {
    expect(stats({ date: '2024-06-01' })).toHaveLength(1);
    expect(stats({ date: '2020-01-01' })).toHaveLength(1);
    const notes = calculate({ ...base, date: '2020-01-01' }, today).sections.filter(
      (section) => section.kind === 'note',
    );
    expect(notes).toHaveLength(2);
  });

  it('lists milestones from week 0', () => {
    const table = calculate({ ...base, date: '2024-01-01' }, today).sections[2];
    expect(table?.kind === 'table' && table.rows.map((row) => row[2])).toEqual([
      '2024-01-15',
      '2024-04-08',
      '2024-07-15',
      '2024-09-16',
      '2024-09-30',
      '2024-10-07',
      '2024-10-14',
      '2024-10-21',
    ]);
  });
});
