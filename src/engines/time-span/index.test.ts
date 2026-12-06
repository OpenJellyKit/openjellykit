import { describe, expect, it } from 'vitest';
import {
  clockTime,
  formatClock,
  formatIsoDuration,
  HOUR,
  MINUTE,
  parseDuration,
  parseTimeOfDay,
  SECOND,
  splitSpan,
} from './index';

describe('parseDuration', () => {
  it('reads units in many spellings', () => {
    expect(parseDuration('1h 30m')).toBe(90 * MINUTE);
    expect(parseDuration('1 hour and 30 minutes')).toBe(90 * MINUTE);
    expect(parseDuration('3d4h')).toBe(76 * HOUR);
    expect(parseDuration('1.5 hours')).toBe(90 * MINUTE);
    expect(parseDuration('1,5h')).toBe(90 * MINUTE);
    expect(parseDuration('2 weeks, 1 day')).toBe(15 * 24 * HOUR);
    expect(parseDuration('250ms')).toBe(250);
    expect(parseDuration('45 SECS')).toBe(45 * SECOND);
    expect(parseDuration('1h + 15m')).toBe(75 * MINUTE);
  });

  it('reads clocks as hours, minutes and seconds', () => {
    expect(parseDuration('2:20:00')).toBe(140 * MINUTE);
    expect(parseDuration('1:30')).toBe(90 * MINUTE);
    expect(parseDuration('0:00:01.5')).toBe(1500);
    expect(parseDuration('100:00:00')).toBe(100 * HOUR);
  });

  it('reads ISO 8601 durations', () => {
    expect(parseDuration('PT1H30M')).toBe(90 * MINUTE);
    expect(parseDuration('P2DT3H')).toBe(51 * HOUR);
    expect(parseDuration('P1W')).toBe(7 * 24 * HOUR);
    expect(parseDuration('pt0.5s')).toBe(500);
    expect(parseDuration('PT36H')).toBe(36 * HOUR);
  });

  it('reads a bare number in the chosen unit', () => {
    expect(parseDuration('90')).toBe(90 * SECOND);
    expect(parseDuration('90', 'minutes')).toBe(90 * MINUTE);
    expect(parseDuration('1.25', 'hours')).toBe(75 * MINUTE);
  });

  it('keeps a leading sign', () => {
    expect(parseDuration('-15m')).toBe(-15 * MINUTE);
    expect(parseDuration('− 1:00')).toBe(-HOUR);
    expect(parseDuration('+PT1M')).toBe(MINUTE);
  });

  it('explains every failure', () => {
    expect(() => parseDuration('')).toThrow('Enter a duration.');
    expect(() => parseDuration('  ')).toThrow('Enter a duration.');
    expect(() => parseDuration('soon')).toThrow('“soon” is not a duration this tool can read.');
    expect(() => parseDuration('3 fortnights')).toThrow(
      '“fortnights” is not a unit of time this tool knows.',
    );
    expect(() => parseDuration('1:75')).toThrow('has minutes or seconds of 60 or more');
    expect(() => parseDuration('P1Y')).toThrow('Years and months have no fixed length');
    expect(() => parseDuration('P1M')).toThrow('Years and months have no fixed length');
    expect(() => parseDuration('PT')).toThrow('is not a duration');
    expect(() => parseDuration('P')).toThrow('is not a duration');
    expect(() => parseDuration('1h 30')).toThrow('is not a duration');
    expect(() => parseDuration('1h 🕐')).toThrow('is not a duration');
    expect(() => parseDuration('99999999999 weeks')).toThrow('longer than this tool can add up');
  });

  it('copes with very long input in linear time', () => {
    const text = '1s '.repeat(50_000);
    expect(parseDuration(text)).toBe(50_000 * SECOND);
    expect(() => parseDuration('1'.repeat(5000) + 'x')).toThrow();
  });
});

describe('formatting', () => {
  it('splits spans', () => {
    expect(splitSpan(-(26 * HOUR + 5 * MINUTE + 9250))).toEqual({
      sign: -1,
      days: 1,
      hours: 2,
      minutes: 5,
      seconds: 9,
      milliseconds: 250,
    });
  });

  it('writes clocks', () => {
    expect(formatClock(90 * MINUTE)).toBe('1:30:00');
    expect(formatClock(26 * HOUR + 5 * MINUTE + 9250)).toBe('26:05:09.250');
    expect(formatClock(-30 * SECOND)).toBe('-0:00:30');
    expect(formatClock(0)).toBe('0:00:00');
  });

  it('writes ISO 8601 durations that read back the same', () => {
    expect(formatIsoDuration(0)).toBe('PT0S');
    expect(formatIsoDuration(90 * MINUTE)).toBe('PT1H30M');
    expect(formatIsoDuration(26 * HOUR + 9250)).toBe('PT26H9.25S');
    expect(formatIsoDuration(-MINUTE)).toBe('-PT1M');
    for (const ms of [1, 999, 61_001, 3 * HOUR + 7, 1e12]) {
      expect(parseDuration(formatIsoDuration(ms))).toBe(ms);
      expect(parseDuration(formatClock(ms))).toBe(ms);
    }
  });
});

describe('time of day', () => {
  it('reads 24-hour and 12-hour times', () => {
    expect(parseTimeOfDay('14:30')).toBe(14 * HOUR + 30 * MINUTE);
    expect(parseTimeOfDay('09:05:07.5')).toBe(9 * HOUR + 5 * MINUTE + 7500);
    expect(parseTimeOfDay('2:30 pm')).toBe(14 * HOUR + 30 * MINUTE);
    expect(parseTimeOfDay('2PM')).toBe(14 * HOUR);
    expect(parseTimeOfDay('12 a.m.')).toBe(0);
    expect(parseTimeOfDay('12:15 pm')).toBe(12 * HOUR + 15 * MINUTE);
    expect(parseTimeOfDay('0:00')).toBe(0);
    expect(parseTimeOfDay('23:59:59')).toBe(24 * HOUR - SECOND);
  });

  it('explains every failure', () => {
    expect(() => parseTimeOfDay('')).toThrow('Enter a time of day.');
    expect(() => parseTimeOfDay('14')).toThrow('“14” is not a time of day this tool can read.');
    expect(() => parseTimeOfDay('24:00')).toThrow('is not a time of day');
    expect(() => parseTimeOfDay('13 pm')).toThrow('is not a time of day');
    expect(() => parseTimeOfDay('0 am')).toThrow('is not a time of day');
    expect(() => parseTimeOfDay('10:60')).toThrow('is not a time of day');
    expect(() => parseTimeOfDay('10:30 m')).toThrow('is not a time of day');
    expect(() => parseTimeOfDay('noon')).toThrow('is not a time of day');
  });

  it('places results on the right day', () => {
    expect(clockTime(25 * HOUR + 1500)).toEqual({
      dayOffset: 1,
      hour: 1,
      minute: 0,
      second: 1,
      millisecond: 500,
    });
    expect(clockTime(-30 * MINUTE)).toMatchObject({ dayOffset: -1, hour: 23, minute: 30 });
    expect(clockTime(0)).toMatchObject({ dayOffset: 0, hour: 0 });
    expect(clockTime(-49 * HOUR)).toMatchObject({ dayOffset: -3, hour: 23 });
  });
});
