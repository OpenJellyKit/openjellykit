import { describe, expect, it } from 'vitest';
import { toDayNumber } from '@/engines/calendar-date';
import { calculate, machineFormats, readInstant, type Environment } from './logic';
import type { Inputs } from './options';
import { s } from './strings';

const MOMENT = Date.UTC(2026, 2, 14, 9, 30);

/** A device two hours east of UTC all year round. */
const env: Environment = {
  nowMs: MOMENT,
  offsetAt: () => 120,
  zoneName: 'Test/Plus_Two',
  clock: (f) =>
    toDayNumber(f) * 86_400_000 +
    (f.hour - 2) * 3_600_000 +
    f.minute * 60_000 +
    f.second * 1000 +
    f.millisecond,
};

const base: Inputs = {
  value: '2026-03-14T09:30:00Z',
  readAs: 'local',
  showIn: 'utc',
  locale: 'en-US',
};

describe('readInstant', () => {
  it('reads timestamps by their number of digits', () => {
    expect(readInstant('1773480600', 'local', env)).toEqual({ ms: MOMENT, source: 'seconds' });
    expect(readInstant('1773480600000', 'local', env)).toEqual({
      ms: MOMENT,
      source: 'milliseconds',
    });
    expect(readInstant('1773480600.5', 'local', env).ms).toBe(MOMENT + 500);
    expect(readInstant('-86400', 'local', env).ms).toBe(-86_400_000);
    expect(readInstant('0', 'local', env).ms).toBe(0);
    expect(() => readInstant('177348060000000', 'local', env)).toThrow(
      'That number is too long for a Unix timestamp in seconds or milliseconds.',
    );
  });

  it('reads dates in the chosen zone unless they name one', () => {
    expect(readInstant('2026-03-14T09:30', 'utc', env)).toEqual({ ms: MOMENT, source: 'utc' });
    expect(readInstant('2026-03-14T11:30', 'local', env)).toEqual({ ms: MOMENT, source: 'local' });
    expect(readInstant('2026-03-14T11:30+02:00', 'utc', env)).toEqual({
      ms: MOMENT,
      source: 'written',
    });
    expect(readInstant(' now ', 'utc', env)).toEqual({ ms: MOMENT, source: 'now' });
  });

  it('reports what it cannot read', () => {
    expect(() => readInstant('', 'utc', env)).toThrow('Enter a date, or a date and time.');
    expect(() => readInstant('14 March 2026', 'utc', env)).toThrow('this tool can read');
    expect(() => readInstant('2026-03-14T25:00', 'utc', env)).toThrow('is not a time of day');
  });
});

describe('machineFormats', () => {
  it('writes every format in UTC', () => {
    expect(machineFormats(MOMENT, 0)).toEqual({
      iso: '2026-03-14T09:30:00Z',
      isoUtc: '2026-03-14T09:30:00.000Z',
      isoBasic: '20260314T093000Z',
      rfc3339: '2026-03-14T09:30:00Z',
      rfc2822: 'Sat, 14 Mar 2026 09:30:00 +0000',
      http: 'Sat, 14 Mar 2026 09:30:00 GMT',
      unixSeconds: '1773480600',
      unixMs: '1773480600000',
      weekDate: '2026-W11-6',
      ordinal: '2026-073',
      spreadsheet: '46095.39583333',
    });
    expect(machineFormats(MOMENT, 0).isoUtc).toBe(new Date(MOMENT).toISOString());
    expect(machineFormats(MOMENT, 0).http).toBe(new Date(MOMENT).toUTCString());
  });

  it('writes local formats with the offset', () => {
    const f = machineFormats(MOMENT + 250, 120);
    expect(f.iso).toBe('2026-03-14T11:30:00.250+02:00');
    expect(f.rfc2822).toBe('Sat, 14 Mar 2026 11:30:00 +0200');
    expect(f.isoBasic).toBe('20260314T113000+0200');
    expect(machineFormats(MOMENT, -330).iso).toBe('2026-03-14T04:00:00-05:30');
    expect(machineFormats(Date.UTC(2026, 0, 1, 1), -120).weekDate).toBe('2026-W01-3');
  });

  it('handles the epoch, early years and the edges of the range', () => {
    expect(machineFormats(0, 0).spreadsheet).toBe('25569');
    expect(machineFormats(Date.UTC(2000, 0, 1) - 1, 0).unixSeconds).toBe('946684799');
    const early = new Date(0);
    early.setUTCFullYear(50, 0, 1);
    expect(machineFormats(early.getTime(), 0).iso).toBe('0050-01-01T00:00:00Z');
    expect(() => machineFormats(Date.UTC(10000, 0, 1), 0)).toThrow(
      'Use a moment between the years 1 and 9999.',
    );
    expect(() => machineFormats(-62_200_000_000_000, 0)).toThrow('Use a moment between');
  });

  it('does not claim Excel agrees before March 1900, where its phantom 29 February shifts it', () => {
    // Excel numbers 1 January 1900 as 1; the serial here (LibreOffice, Sheets) is 2.
    expect(machineFormats(Date.UTC(1900, 0, 1), 0).spreadsheet).toBe('2');
    expect(s.spreadsheetHint).toMatch(/1 March 1900/);
  });
});

describe('calculate', () => {
  it('explains how the input was read', () => {
    expect(calculate(base, env).summary?.text).toBe('Read as a date and time with its own zone.');
    expect(calculate({ ...base, value: '2026-03-14 11:30' }, env).summary?.text).toBe(
      'Read in your time zone (Test/Plus_Two), as it names no zone.',
    );
  });

  it('shows the chosen zone and language', () => {
    const utc = calculate(base, env);
    const [standard, written] = utc.sections;
    expect(standard?.kind === 'rows' && standard.title).toBe('Shown in UTC');
    expect(written?.kind === 'rows' && written.rows[0]?.value).toContain(
      'Saturday, March 14, 2026',
    );
    const local = calculate({ ...base, showIn: 'local', locale: 'de-DE' }, env);
    const [localStandard, localWritten] = local.sections;
    expect(localStandard?.kind === 'rows' && localStandard.rows[0]?.value).toBe(
      '2026-03-14T11:30:00+02:00',
    );
    expect(localWritten?.kind === 'rows' && localWritten.rows[0]?.value).toContain('Samstag');
  });
});
