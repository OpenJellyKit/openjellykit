import { describe, expect, it } from 'vitest';
import { HOUR, MINUTE } from '@/engines/time-span';
import { calculate, dayLabel, formatTime, shiftTime, timeBetween } from './logic';
import type { Inputs } from './options';

const base: Inputs = {
  mode: 'shift',
  start: '09:30',
  operation: 'add',
  amount: '2h 45m',
  end: '17:15',
  clock12: false,
};

const shifted = (start: string, amount: string, subtract = false, clock12 = false) => {
  const time = shiftTime(start, amount, subtract);
  return `${formatTime(time, clock12)} ${time.dayOffset}`;
};

describe('shiftTime', () => {
  it('adds and subtracts within a day', () => {
    expect(shifted('09:30', '2h 45m')).toBe('12:15 0');
    expect(shifted('09:30', '45', true)).toBe('08:45 0');
    expect(shifted('2:30 pm', '1:15:30')).toBe('15:45:30 0');
    expect(shifted('12:00', '0')).toBe('12:00 0');
  });

  it('crosses midnight in both directions', () => {
    expect(shifted('22:00', '3h')).toBe('01:00 1');
    expect(shifted('01:00', '90m', true)).toBe('23:30 -1');
    expect(shifted('00:00', '50h')).toBe('02:00 2');
    expect(shifted('23:59:59', '1s')).toBe('00:00 1');
    expect(shifted('06:00', '-2h')).toBe('04:00 0');
  });

  it('writes 12-hour times', () => {
    expect(shifted('11:30', '30m', false, true)).toBe('12:00 PM 0');
    expect(shifted('23:30', '45m', false, true)).toBe('12:15 AM 1');
    expect(shifted('09:00', '0.5s', false, true)).toBe('9:00:00.500 AM 0');
  });

  it('reports bad input', () => {
    expect(() => shiftTime('25:00', '1h', false)).toThrow('is not a time of day');
    expect(() => shiftTime('', '1h', false)).toThrow('Enter a time of day.');
    expect(() => shiftTime('10:00', '', false)).toThrow('Enter a duration.');
    expect(() => shiftTime('10:00', 'a while', false)).toThrow('is not a duration');
  });
});

describe('timeBetween', () => {
  it('measures forwards and overnight', () => {
    expect(timeBetween('09:30', '17:15')).toEqual({ ms: 7 * HOUR + 45 * MINUTE, overnight: false });
    expect(timeBetween('22:00', '06:30')).toEqual({ ms: 8 * HOUR + 30 * MINUTE, overnight: true });
    expect(timeBetween('9 am', '9 am')).toEqual({ ms: 0, overnight: false });
    expect(timeBetween('00:00', '23:59:59.999').ms).toBe(24 * HOUR - 1);
  });
});

describe('dayLabel', () => {
  it('names every offset', () => {
    expect([-3, -1, 0, 1, 2].map(dayLabel)).toEqual([
      '3 days earlier',
      'Previous day',
      'Same day',
      'Next day',
      '2 days later',
    ]);
  });
});

describe('calculate', () => {
  it('summarises a shifted time', () => {
    expect(calculate(base).summary?.text).toBe('09:30 plus 2:45:00 is 12:15 (same day).');
    expect(
      calculate({ ...base, operation: 'subtract', start: '1:00 am', clock12: true }).summary?.text,
    ).toBe('1:00 AM minus 2:45:00 is 10:15 PM (previous day).');
  });

  it('summarises the time between two times', () => {
    const readout = calculate({ ...base, mode: 'between', start: '22:00', end: '06:30' });
    expect(readout.summary?.text).toBe('From 22:00 to 06:30 is 8:30:00.');
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '8:30:00',
      '8.5',
      '510',
      '30,600',
    ]);
    expect(readout.sections.some((section) => section.kind === 'note')).toBe(true);
  });
});
