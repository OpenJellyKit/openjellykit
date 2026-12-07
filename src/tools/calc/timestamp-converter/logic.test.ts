import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  dayOfYear,
  formatOffset,
  isoWeek,
  isoWithOffset,
  parseInstant,
  relative,
  timestampReadout,
  type TimestampEnvironment,
} from './logic';

const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);
const lisbonSummer: TimestampEnvironment = {
  nowMs: NOW,
  offsetAt: () => 60,
  zoneName: 'Europe/Lisbon',
};

describe('parseInstant', () => {
  it('recognises the precision from the number of digits', () => {
    expect(parseInstant('1767225600')).toEqual({ ms: 1767225600000, source: 'seconds' });
    expect(parseInstant('1767225600000')).toEqual({ ms: 1767225600000, source: 'milliseconds' });
    expect(parseInstant('1767225600000000')).toEqual({ ms: 1767225600000, source: 'microseconds' });
    expect(parseInstant('1767225600000000000')).toEqual({
      ms: 1767225600000,
      source: 'nanoseconds',
    });
  });

  it('accepts zero, negative and fractional timestamps', () => {
    expect(parseInstant('0').ms).toBe(0);
    expect(parseInstant('-86400').ms).toBe(-86_400_000);
    expect(parseInstant('1.5').ms).toBe(1500);
  });

  it('reads ISO dates and "now"', () => {
    expect(parseInstant('2026-01-01T00:00:00Z')).toEqual({ ms: NOW, source: 'date' });
    expect(parseInstant('2026-01-01T02:00:00+02:00').ms).toBe(NOW);
    expect(parseInstant(' NOW ', 42)).toEqual({ ms: 42, source: 'date' });
  });

  it('reports how an ISO date without an offset was placed', () => {
    // ECMAScript reads a date alone as UTC and a date with a time as local.
    const localMidnight = new Date(2026, 0, 1).getTime();
    expect(parseInstant('2026-01-01')).toEqual({ ms: NOW, source: 'date-utc' });
    expect(parseInstant('2026-01')).toEqual({ ms: NOW, source: 'date-utc' });
    expect(parseInstant('+002026-01-01')).toEqual({ ms: NOW, source: 'date-utc' });
    expect(parseInstant('2026-01-01T00:00')).toEqual({ ms: localMidnight, source: 'date-local' });
    expect(parseInstant('2026-01-01T00:00:00.000')).toEqual({
      ms: localMidnight,
      source: 'date-local',
    });
  });

  it('claims nothing about dates that name their zone or are not ISO', () => {
    expect(parseInstant('2026-01-01T00:00Z').source).toBe('date');
    expect(parseInstant('2026-01-01T02:00:00+02:00').source).toBe('date');
    expect(parseInstant('Thu, 01 Jan 2026 00:00:00 GMT')).toEqual({ ms: NOW, source: 'date' });
  });

  it('rejects empty, unreadable and out-of-range input', () => {
    expect(() => parseInstant('  ')).toThrow(ToolError);
    expect(() => parseInstant('not a date')).toThrow(/could not be read/);
    expect(() => parseInstant('+300000-01-01T00:00:00Z')).toThrow(ToolError);
  });

  it('keeps large timestamps of every precision in range', () => {
    // 14 digits of milliseconds is the year 5138, still a valid date.
    expect(parseInstant('99999999999999').source).toBe('milliseconds');
    expect(new Date(parseInstant('99999999999').ms).getUTCFullYear()).toBe(5138);
  });

  it('normalizes space-separated ISO timestamps across browsers', () => {
    const localTime = new Date(2025, 2, 15, 14, 30, 0).getTime();
    expect(parseInstant('2025-03-15 14:30:00')).toEqual({ ms: localTime, source: 'date-local' });
    expect(parseInstant('2025-03-15 14:30:00Z')).toEqual({
      ms: Date.UTC(2025, 2, 15, 14, 30, 0),
      source: 'date',
    });
  });

  it('rejects overly long numeric strings before calling BigInt', () => {
    expect(() => parseInstant('9'.repeat(1000))).toThrow(ToolError);
    expect(() => parseInstant(`-${'1'.repeat(1000)}`)).toThrow(/outside the range/);
  });
});

describe('formatting', () => {
  it('formats offsets', () => {
    expect(formatOffset(0)).toBe('+00:00');
    expect(formatOffset(330)).toBe('+05:30');
    expect(formatOffset(-480)).toBe('-08:00');
    expect(formatOffset(-210)).toBe('-03:30');
  });

  it('writes ISO 8601 with an offset', () => {
    expect(isoWithOffset(NOW, 120)).toBe('2026-01-01T02:00:00+02:00');
    expect(isoWithOffset(NOW, -300)).toBe('2025-12-31T19:00:00-05:00');
  });

  it('keeps the seconds when the year is written with six digits', () => {
    // 982246401 is 2001-02-15T14:13:21Z, and 3,200 years earlier is the year -1199.
    expect(isoWithOffset(-99_999_999_999_000, 60)).toBe('-001199-02-15T15:13:21+01:00');
    expect(isoWithOffset(Date.parse('+012345-01-01T00:00:00Z'), 0)).toBe(
      '+012345-01-01T00:00:00+00:00',
    );
    expect(isoWithOffset(Date.parse('+010000-01-01T00:00:00Z'), -60)).toBe(
      '9999-12-31T23:00:00-01:00',
    );
  });

  it('refuses a local time that falls outside the range of a Date', () => {
    const last = 8.64e15;
    expect(() => isoWithOffset(last, 60)).toThrow(ToolError);
    expect(() => isoWithOffset(-last, -300)).toThrow(/outside the range/);
    expect(isoWithOffset(last, -300)).toBe('+275760-09-12T19:00:00-05:00');
    expect(isoWithOffset(-last, 60)).toBe('-271821-04-20T01:00:00+01:00');
  });

  it('computes ISO week numbers across year boundaries', () => {
    expect(isoWeek(Date.UTC(2026, 0, 1))).toEqual({ year: 2026, week: 1 });
    expect(isoWeek(Date.UTC(2021, 0, 3))).toEqual({ year: 2020, week: 53 });
    expect(isoWeek(Date.UTC(2024, 11, 30))).toEqual({ year: 2025, week: 1 });
    expect(isoWeek(Date.UTC(2026, 5, 15))).toEqual({ year: 2026, week: 25 });
  });

  it('computes the day of the year, including leap years', () => {
    expect(dayOfYear(Date.UTC(2026, 0, 1))).toBe(1);
    expect(dayOfYear(Date.UTC(2026, 11, 31))).toBe(365);
    expect(dayOfYear(Date.UTC(2024, 11, 31))).toBe(366);
    expect(dayOfYear(Date.UTC(2024, 2, 1))).toBe(61);
    expect(dayOfYear(Date.UTC(2024, 1, 29))).toBe(60);
    expect(dayOfYear(Date.UTC(2100, 11, 31))).toBe(365);
  });

  /*
   * The Gregorian calendar repeats every 400 years, so the expected values
   * are those of the same date in a year 400n later: 68 matches 2068, 0
   * matches 2000, -4 matches 396, -271821 matches 179 and 275760 matches 160.
   */
  it('takes years 0 to 99 as written, not as 1900 to 1999', () => {
    const september68 = -60_000_000_000_000;
    expect(new Date(september68).toISOString()).toBe('0068-09-03T13:20:00.000Z');
    expect(isoWeek(september68)).toEqual({ year: 68, week: 36 });
    expect(dayOfYear(september68)).toBe(247);

    // Year 0 is a leap year, which 1900 is not.
    const endOfYear0 = Date.parse('0000-12-31T00:00:00Z');
    expect(dayOfYear(endOfYear0)).toBe(366);
    expect(isoWeek(endOfYear0)).toEqual({ year: 0, week: 52 });
    expect(dayOfYear(Date.parse('0000-03-01T00:00:00Z'))).toBe(61);
    expect(dayOfYear(Date.parse('0099-12-31T00:00:00Z'))).toBe(365);
  });

  it('counts days and weeks in years before 0 and at both ends of the range', () => {
    expect(dayOfYear(Date.parse('-000004-12-31T00:00:00Z'))).toBe(366);
    expect(isoWeek(-99_999_999_999_000)).toEqual({ year: -1199, week: 7 });
    expect(dayOfYear(-8.64e15)).toBe(110);
    expect(isoWeek(-8.64e15)).toEqual({ year: -271821, week: 16 });
    expect(dayOfYear(8.64e15)).toBe(257);
    expect(isoWeek(8.64e15)).toEqual({ year: 275760, week: 37 });
  });

  it('describes relative time in both directions', () => {
    expect(relative(NOW - 90_000, NOW)).toBe('1 minute ago');
    expect(relative(NOW + 3 * 86_400_000, NOW)).toBe('in 3 days');
    expect(relative(NOW, NOW)).toBe('now');
  });
});

describe('timestampReadout', () => {
  const newYorkWinter: TimestampEnvironment = { nowMs: NOW, offsetAt: () => -300 };
  const rowsOf = (input: string, environment: TimestampEnvironment = lisbonSummer) => {
    const rows = timestampReadout(input, environment).sections.flatMap((section) =>
      section.kind === 'rows' ? section.rows : [],
    );
    return (label: string, nth = 0) => rows.filter((row) => row.label === label)[nth]?.value;
  };

  it('shows the same instant in every format', () => {
    const readout = timestampReadout('1767225600', lisbonSummer);
    expect(readout.summary?.text).toBe('Read as a Unix timestamp in seconds. That is now.');
    const value = rowsOf('1767225600');
    expect(value('Seconds')).toBe('1767225600');
    expect(value('Milliseconds')).toBe('1767225600000');
    expect(value('ISO 8601')).toBe('2026-01-01T00:00:00.000Z');
    expect(value('RFC 2822')).toBe('Thu, 01 Jan 2026 00:00:00 +0000');
    expect(value('Day')).toBe('Thursday, day 1 of the year');
    expect(value('ISO week')).toBe('2026-W01');
    expect(value('ISO 8601', 1)).toBe('2026-01-01T01:00:00+01:00');
    expect(value('UTC offset')).toBe('+01:00');
  });

  it('names the local zone in the section title', () => {
    const titles = timestampReadout('0', lisbonSummer).sections.map((section) =>
      'title' in section ? section.title : '',
    );
    expect(titles).toContain('Your time zone (Europe/Lisbon)');
  });

  it('handles dates before the epoch', () => {
    const rows = timestampReadout('-1', lisbonSummer).sections.flatMap((section) =>
      section.kind === 'rows' ? section.rows : [],
    );
    expect(rows.find((row) => row.label === 'ISO 8601')?.value).toBe('1969-12-31T23:59:59.000Z');
  });

  it('says which zone a date without one was read in', () => {
    expect(timestampReadout('2025-12-31', lisbonSummer).summary?.text).toBe(
      'Read as a date at midnight UTC, because it has no time. That is 1 day ago.',
    );
    expect(timestampReadout('2026-01-02T12:00', lisbonSummer).summary?.text).toMatch(
      /^Read as a date in your local time zone, because it names no zone\. That is in /,
    );
    expect(timestampReadout('2025-12-31T00:00:00Z', lisbonSummer).summary?.text).toBe(
      'Read as a date. That is 1 day ago.',
    );
  });

  it('writes local time in full for years outside 0000 to 9999', () => {
    const value = rowsOf('-99999999999');
    expect(value('ISO 8601')).toBe('-001199-02-15T14:13:21.000Z');
    expect(value('ISO 8601', 1)).toBe('-001199-02-15T15:13:21+01:00');
    expect(value('ISO week')).toBe('-001199-W07');
  });

  it('shows the week and day for years 0 to 99', () => {
    const year68 = rowsOf('-60000000000');
    expect(year68('ISO 8601')).toBe('0068-09-03T13:20:00.000Z');
    expect(year68('Day')).toBe('Monday, day 247 of the year');
    expect(year68('ISO week')).toBe('0068-W36');

    const year0 = rowsOf('0000-12-31T00:00:00Z');
    expect(year0('Day')).toBe('Sunday, day 366 of the year');
    expect(year0('ISO week')).toBe('0000-W52');
  });

  it('refuses an instant whose local time is past either end of the range', () => {
    const last = '+275760-09-13T00:00:00Z';
    const first = '-271821-04-20T00:00:00Z';
    expect(() => timestampReadout(last, lisbonSummer)).toThrow(ToolError);
    expect(() => timestampReadout(last, lisbonSummer)).toThrow(/outside the range of dates/);
    expect(() => timestampReadout(first, newYorkWinter)).toThrow(ToolError);
  });

  it('shows the first and last instants where local time stays in range', () => {
    const last = rowsOf('+275760-09-13T00:00:00Z', newYorkWinter);
    expect(last('ISO 8601', 1)).toBe('+275760-09-12T19:00:00-05:00');
    expect(last('Day')).toBe('Saturday, day 257 of the year');
    expect(last('ISO week')).toBe('+275760-W37');

    const first = rowsOf('-271821-04-20T00:00:00Z');
    expect(first('ISO 8601', 1)).toBe('-271821-04-20T01:00:00+01:00');
    expect(first('Day')).toBe('Tuesday, day 110 of the year');
    expect(first('ISO week')).toBe('-271821-W16');
  });
});
