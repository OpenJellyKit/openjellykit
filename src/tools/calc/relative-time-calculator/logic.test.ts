import { describe, expect, it } from 'vitest';
import { deviceClock } from '@/engines/calendar-date';
import { calculate, phrase, pickUnit, relativeTime, type Environment } from './logic';
import type { Inputs } from './options';

const NOW = Date.UTC(2026, 2, 14, 12, 0);
const env: Environment = { nowMs: NOW, clock: deviceClock };
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const base: Inputs = {
  target: '2026-03-17T12:00Z',
  base: '',
  readAs: 'utc',
  unit: 'auto',
  numeric: 'auto',
  style: 'long',
  locale: 'en-US',
};

const en = (diff: number, numeric: Inputs['numeric'] = 'always') => {
  const { unit, value } = pickUnit(diff, 'auto');
  return phrase(value, unit, { locale: 'en-US', numeric, style: 'long' });
};

describe('pickUnit', () => {
  it('chooses the best-fitting unit', () => {
    expect(en(0)).toBe('in 0 seconds');
    expect(en(-45_000)).toBe('45 seconds ago');
    expect(en(59_400)).toBe('in 59 seconds');
    expect(en(59_600)).toBe('in 1 minute');
    expect(en(-90 * MIN)).toBe('2 hours ago');
    expect(en(3 * DAY)).toBe('in 3 days');
    expect(en(-10 * DAY)).toBe('1 week ago');
    expect(en(40 * DAY)).toBe('in 1 month');
    expect(en(-200 * DAY)).toBe('7 months ago');
    expect(en(800 * DAY)).toBe('in 2 years');
    expect(en(-9000 * 365.2425 * DAY)).toBe('9,000 years ago');
  });

  it('uses a fixed unit when asked', () => {
    expect(pickUnit(36 * HOUR, 'hour')).toEqual({ unit: 'hour', value: 36 });
    expect(pickUnit(-36 * HOUR, 'day')).toEqual({ unit: 'day', value: -2 });
    expect(pickUnit(10 * 1000, 'year')).toEqual({ unit: 'year', value: 0 });
    expect(Object.is(pickUnit(-1000, 'year').value, 0)).toBe(true);
  });
});

describe('phrase', () => {
  it('uses words where the language has them', () => {
    expect(phrase(-1, 'day', { locale: 'en-US', numeric: 'auto', style: 'long' })).toBe(
      'yesterday',
    );
    expect(phrase(1, 'day', { locale: 'de-DE', numeric: 'auto', style: 'long' })).toBe('morgen');
    expect(phrase(-1, 'day', { locale: 'en-US', numeric: 'always', style: 'long' })).toBe(
      '1 day ago',
    );
    expect(phrase(3, 'month', { locale: 'en-US', numeric: 'always', style: 'short' })).toBe(
      'in 3 mo.',
    );
    expect(phrase(-2, 'hour', { locale: 'fr-FR', numeric: 'always', style: 'long' })).toBe(
      'il y a 2 heures',
    );
    expect(phrase(5, 'minute', { locale: 'ja-JP', numeric: 'always', style: 'long' })).toBe(
      '5 分後',
    );
  });
});

describe('relativeTime', () => {
  it('compares with now by default, or with another moment', () => {
    expect(relativeTime(base, env)).toMatchObject({ diffMs: 3 * DAY, unit: 'day', value: 3 });
    expect(relativeTime({ ...base, base: '2026-03-18T12:00Z' }, env)).toMatchObject({
      unit: 'day',
      value: -1,
    });
    expect(relativeTime({ ...base, target: '1773489600' }, env).target).toBe(NOW);
    expect(relativeTime({ ...base, target: 'now' }, env).diffMs).toBe(0);
  });

  it('reports bad input', () => {
    expect(() => relativeTime({ ...base, target: '' }, env)).toThrow(
      'Enter a date, or a date and time.',
    );
    expect(() => relativeTime({ ...base, target: 'next week' }, env)).toThrow('this tool can read');
    expect(() => relativeTime({ ...base, base: '2026-13-01' }, env)).toThrow('not a day');
    expect(() => relativeTime({ ...base, target: '-99999999999' }, env)).toThrow(
      'Use a moment between the years 1 and 9999.',
    );
  });
});

describe('calculate', () => {
  it('leads with the phrase and lists it in other languages', () => {
    const readout = calculate({ ...base, target: '2026-03-13T12:00Z' }, env);
    expect(readout.summary?.text).toBe('yesterday');
    const [stats, , table] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      'yesterday',
      '1 day',
      'In the past',
    ]);
    expect(table?.kind === 'table' && table.rows[0]).toEqual(['English', 'yesterday']);
    expect(table?.kind === 'table' && table.rows.length).toBe(16);
  });

  it('describes the exact difference', () => {
    const readout = calculate({ ...base, target: '2026-03-15T15:04:05Z', numeric: 'always' }, env);
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[1]?.value).toBe(
      '1 day 3 hours 4 minutes 5 seconds',
    );
    expect(readout.summary?.text).toBe('in 1 day');
  });
});
