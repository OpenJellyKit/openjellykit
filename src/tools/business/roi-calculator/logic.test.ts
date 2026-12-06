import { describe, expect, it } from 'vitest';
import { calculateRoi, roiReadout } from './logic';

const base = { invested: 10_000, returned: 13_500, period: 3, unit: 'years' as const };

describe('calculateRoi', () => {
  it('matches hand-worked figures', () => {
    // 13,500 / 10,000 = 1.35; 1.35^(1/3) = 1.105209...
    const result = calculateRoi(base);
    expect(result.gain).toBe(3500);
    expect(result.roi).toBeCloseTo(0.35, 12);
    expect(result.annualized).toBeCloseTo(0.105209, 6);
  });

  it('annualizes a doubling over seven years near the rule of 72', () => {
    expect(calculateRoi({ ...base, returned: 20_000, period: 7 }).annualized).toBeCloseTo(
      0.1040895,
      6,
    );
  });

  it('converts months and days to years', () => {
    expect(calculateRoi({ ...base, period: 36, unit: 'months' }).annualized).toBeCloseTo(
      calculateRoi(base).annualized,
      12,
    );
    const halfYear = calculateRoi({ ...base, returned: 11_000, period: 182.625, unit: 'days' });
    expect(halfYear.years).toBe(0.5);
    expect(halfYear.annualized).toBeCloseTo(0.21, 12);
  });

  it('handles a total loss and a break-even', () => {
    const lost = calculateRoi({ ...base, returned: 0 });
    expect(lost.roi).toBe(-1);
    expect(lost.annualized).toBe(-1);
    expect(calculateRoi({ ...base, returned: 10_000 }).annualized).toBe(0);
  });

  it.each([
    [{ ...base, invested: 0 }, 'Enter an amount invested greater than zero.'],
    [{ ...base, invested: Number.NaN }, 'Enter an amount invested greater than zero.'],
    [{ ...base, returned: -1 }, 'Enter a final value of zero or more.'],
    [{ ...base, returned: 1e16 }, 'Those amounts are too large to calculate.'],
    [{ ...base, period: 0 }, 'Enter a holding period greater than zero.'],
    [{ ...base, period: 1001 }, 'Enter a holding period of 1,000 years or less.'],
    [
      { invested: 1, returned: 1e15, period: 1, unit: 'days' as const },
      'Those amounts are too large to calculate.',
    ],
  ])('rejects %o', (inputs, message) => {
    expect(() => calculateRoi(inputs)).toThrow(message);
  });
});

describe('roiReadout', () => {
  it('summarises a gain', () => {
    const readout = roiReadout(base);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'A 35% return, or 10.52% a year compounded.',
    });
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '35%',
      '10.52%',
      '3,500.00',
    ]);
  });

  it('summarises a loss and labels it as one', () => {
    const readout = roiReadout({ ...base, returned: 8000, period: 2 });
    expect(readout.summary?.text).toBe('A 20% loss, or -10.56% a year compounded.');
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[2]).toEqual({ label: 'Loss', value: '2,000.00' });
  });

  it('warns when a short period is annualized', () => {
    const readout = roiReadout({ ...base, period: 3, unit: 'months' });
    expect(readout.sections.some((part) => part.kind === 'note' && part.tone === 'warn')).toBe(
      true,
    );
  });
});
