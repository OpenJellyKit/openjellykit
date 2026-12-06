import { describe, expect, it } from 'vitest';
import { HOUR, MINUTE } from '@/engines/time-span';
import { defaultValues } from '@/lib/fields';
import { calculate, formatClock, formatLength, suggestions } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);
const times = (inputs: Partial<Inputs>, clock: Inputs['clock'] = '24') =>
  suggestions({ ...base, ...inputs }).map((entry) => formatClock(entry.time, clock));

describe('suggestions', () => {
  it('counts back whole cycles and the time to fall asleep from a wake-up time', () => {
    expect(times({ mode: 'wake', wakeAt: '7:00' })).toEqual(['21:45', '23:15', '00:45', '02:15']);
  });

  it('counts forward from a bedtime', () => {
    expect(times({ mode: 'bed', bedAt: '10:30 pm' })).toEqual(['03:15', '04:45', '06:15', '07:45']);
  });

  it('uses the cycle length and falling-asleep time given', () => {
    expect(times({ mode: 'wake', wakeAt: '6:30', cycle: 100, fallAsleep: 0 })).toEqual([
      '20:30',
      '22:10',
      '23:50',
      '01:30',
    ]);
  });

  it('wraps around midnight in both directions', () => {
    expect(times({ mode: 'wake', wakeAt: '0:00', fallAsleep: 0 })).toEqual([
      '15:00',
      '16:30',
      '18:00',
      '19:30',
    ]);
    expect(times({ mode: 'bed', bedAt: '23:59', fallAsleep: 120, cycle: 120 })).toEqual([
      '07:59',
      '09:59',
      '11:59',
      '13:59',
    ]);
  });

  it('reports the sleep length of each option', () => {
    expect(suggestions(base).map((entry) => entry.sleepMs)).toEqual(
      [9, 7.5, 6, 4.5].map((hours) => hours * HOUR),
    );
  });

  it('refuses times and lengths it cannot use', () => {
    expect(() => suggestions({ ...base, wakeAt: '' })).toThrow('Enter a time of day.');
    expect(() => suggestions({ ...base, wakeAt: '25:00' })).toThrow('“25:00” is not a time');
    expect(() => suggestions({ ...base, wakeAt: '７時' })).toThrow('is not a time');
    expect(() => suggestions({ ...base, cycle: 30 })).toThrow(
      'Cycle length must be from 60 to 120 minutes.',
    );
    expect(() => suggestions({ ...base, fallAsleep: Number.NaN })).toThrow(
      'Time to fall asleep must be from 0 to 120 minutes.',
    );
  });
});

describe('formatting', () => {
  it('writes 12-hour and 24-hour clocks', () => {
    expect(formatClock(0, '12')).toBe('12:00 am');
    expect(formatClock(12 * HOUR, '12')).toBe('12:00 pm');
    expect(formatClock(23 * HOUR + 15 * MINUTE, '12')).toBe('11:15 pm');
    expect(formatClock(23 * HOUR + 15 * MINUTE, '24')).toBe('23:15');
  });

  it('writes lengths in hours and minutes', () => {
    expect(formatLength(7.5 * HOUR)).toBe('7 h 30 min');
    expect(formatLength(9 * HOUR)).toBe('9 h');
  });

  it('leads with five cycles and marks which options reach seven hours', () => {
    const readout = calculate(base);
    expect(readout.summary?.text).toBe(
      'Go to bed at 23:15 for five full cycles (7 h 30 min of sleep).',
    );
    const table = readout.sections[1];
    expect(table?.kind === 'table' && table.rows.map((row) => row[3])).toEqual([
      'Yes, 7 h or more',
      'Yes, 7 h or more',
      'No, under 7 h',
      'No, under 7 h',
    ]);
    expect(calculate({ ...base, mode: 'bed', clock: '12' }).summary?.text).toBe(
      'Set your alarm for 6:15 am for five full cycles (7 h 30 min of sleep).',
    );
  });
});
