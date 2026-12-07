import { describe, expect, it } from 'vitest';
import { estimateCrackTime } from './strength';

describe('estimateCrackTime', () => {
  it('reports less than a second for zero, negative, NaN, or sub-second entropy', () => {
    expect(estimateCrackTime(0)).toBe('less than a second');
    expect(estimateCrackTime(-10)).toBe('less than a second');
    expect(estimateCrackTime(Number.NaN)).toBe('less than a second');
    expect(estimateCrackTime(10)).toBe('less than a second');
    expect(estimateCrackTime(14)).toBe('less than a second');
  });

  it('formats singular and plural seconds, minutes, hours, days, months, and years', () => {
    // 2^(bits - 1) / 1e4 seconds:
    // ~1.16 seconds -> rounds to 1 second
    expect(estimateCrackTime(14.5)).toBe('1 second');
    expect(estimateCrackTime(20)).toBe('52 seconds');

    // ~1.2 minutes -> rounds to 1 minute
    expect(estimateCrackTime(Math.log2(2 * 60 * 1e4) + 0.1)).toBe('1 minute');
    expect(estimateCrackTime(25)).toBe('28 minutes');

    // ~1.1 hours -> rounds to 1 hour
    expect(estimateCrackTime(Math.log2(2 * 3600 * 1e4) + 0.1)).toBe('1 hour');
    expect(estimateCrackTime(30)).toBe('15 hours');

    // ~1.1 days -> rounds to 1 day
    expect(estimateCrackTime(Math.log2(2 * 86_400 * 1e4) + 0.1)).toBe('1 day');
    expect(estimateCrackTime(34)).toBe('10 days');

    // ~1.1 months (31 days/month) -> rounds to 1 month
    expect(estimateCrackTime(Math.log2(2 * 31 * 86_400 * 1e4) + 0.1)).toBe('1 month');
    expect(estimateCrackTime(38)).toBe('5 months');

    // ~1.1 years (12 * 31 days/year) -> rounds to 1 year
    expect(estimateCrackTime(Math.log2(2 * 12 * 31 * 86_400 * 1e4) + 0.1)).toBe('1 year');
    expect(estimateCrackTime(42)).toBe('7 years');
  });

  it('reports centuries for high and huge entropy without overflowing', () => {
    expect(estimateCrackTime(50)).toBe('centuries');
    expect(estimateCrackTime(128)).toBe('centuries');
    expect(estimateCrackTime(822.5)).toBe('centuries');
    expect(estimateCrackTime(2000)).toBe('centuries');
    expect(estimateCrackTime(Number.POSITIVE_INFINITY)).toBe('centuries');
  });
});
