import { describe, expect, it } from 'vitest';
import { calculate, dateDifference } from './logic';
import meta from './meta';
import type { Inputs } from './options';

const base: Inputs = {
  start: '2026-01-01',
  end: '2026-12-31',
  includeEnd: false,
  weekend: 'sat-sun',
};
const run = (patch: Partial<Inputs>) => dateDifference({ ...base, ...patch });

describe('dateDifference', () => {
  it('measures a year with and without the end date', () => {
    expect(run({})).toMatchObject({ totalDays: 364, years: 0, months: 11, days: 30 });
    expect(run({ includeEnd: true })).toMatchObject({
      totalDays: 365,
      years: 1,
      months: 0,
      days: 0,
    });
  });

  it('crosses leap days correctly', () => {
    expect(run({ start: '2024-02-28', end: '2024-03-01' }).totalDays).toBe(2);
    expect(run({ start: '2023-02-28', end: '2023-03-01' }).totalDays).toBe(1);
    expect(run({ start: '2000-01-01', end: '2100-01-01' }).totalDays).toBe(36_525);
  });

  it('counts business days for each weekend pattern', () => {
    // 2026-03-16 is a Monday; the following Monday is not counted without includeEnd.
    const week = { start: '2026-03-16', end: '2026-03-23' };
    expect(run(week).businessDays).toBe(5);
    expect(run({ ...week, includeEnd: true }).businessDays).toBe(6);
    expect(run({ ...week, weekend: 'fri-sat' }).businessDays).toBe(5);
    expect(run({ ...week, weekend: 'sun' }).businessDays).toBe(6);
    expect(run({ ...week, weekend: 'none' }).businessDays).toBe(7);
    expect(run({ start: '2026-01-01', end: '2026-01-31', includeEnd: true }).businessDays).toBe(22);
  });

  it('measures backwards spans', () => {
    const result = run({ start: '2026-12-31', end: '2026-01-01' });
    expect(result).toMatchObject({ sign: -1, totalDays: 364, months: 11, days: 30 });
    expect(run({ start: '2026-03-14', end: '2026-03-14' })).toMatchObject({
      sign: 1,
      totalDays: 0,
      businessDays: 0,
    });
  });

  it('handles the whole supported range', () => {
    expect(run({ start: '0001-01-01', end: '9999-12-31' })).toMatchObject({
      years: 9998,
      months: 11,
      days: 30,
      totalDays: 3_652_058,
    });
    expect(() => run({ start: '0001-01-01', end: '9999-12-31', includeEnd: true })).toThrow(
      'Use a year from 1 to 9999.',
    );
  });

  it('reports bad dates', () => {
    expect(() => run({ start: '' })).toThrow('Enter a date.');
    expect(() => run({ end: '31/12/2026' })).toThrow('is not a date this tool can read');
    expect(() => run({ end: '2026-02-30' })).toThrow('is not a day in the calendar');
  });
});

describe('calculate', () => {
  it('leads with total days and spells out the span', () => {
    const readout = calculate({ ...base, start: '2026-01-31', end: '2027-03-02' }, 'en-US');
    expect(readout.summary?.text).toBe('1 year, 1 month and 2 days, 395 days in all.');
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '395',
      '1 year, 1 month and 2 days',
      '56 weeks and 3 days',
      '281',
    ]);
  });

  it('says when the dates are reversed and names the dates', () => {
    const readout = calculate({ ...base, start: '2026-03-14', end: '2026-03-13' }, 'en-US');
    expect(readout.summary?.text).toBe('1 day. The end date is before the start date.');
    const dates = readout.sections.at(-1);
    expect(dates?.kind === 'rows' && dates.rows[0]?.value).toBe('Friday, March 13, 2026');
  });

  it('writes zero as days', () => {
    const readout = calculate({ ...base, end: '2026-01-01' }, 'en-US');
    expect(readout.summary?.text).toBe('0 days.');
  });
});

describe('the end-date answer in the FAQ', () => {
  it('does not promise one more business day when the end date is on the weekend', () => {
    // 2026-03-14 is a Saturday: counting it adds a calendar day but no business day.
    const span = { start: '2026-03-09', end: '2026-03-14' };
    expect(run({ ...span, includeEnd: true }).totalDays).toBe(run(span).totalDays + 1);
    expect(run({ ...span, includeEnd: true }).businessDays).toBe(run(span).businessDays);
    const answer = meta.faq?.find((item) => item.q === 'Is the end date counted?')?.a ?? '';
    expect(answer).not.toMatch(/every figure/);
    expect(answer).toMatch(/weekday/);
  });
});
