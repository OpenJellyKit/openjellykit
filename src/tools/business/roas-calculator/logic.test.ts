import { describe, expect, it } from 'vitest';
import { calculateRoas, roasReadout } from './logic';
import type { Inputs } from './options';

const base: Inputs = { revenue: 8400, spend: 2000, margin: 40 };

describe('calculateRoas', () => {
  it('matches hand-worked figures', () => {
    const result = calculateRoas(base);
    expect(result.roas).toBe(4.2);
    expect(result.breakEven).toBe(2.5);
    expect(result.breakEvenRevenue).toBe(5000);
    // 8,400 × 0.4 − 2,000 = 1,360.
    expect(result.profit).toBeCloseTo(1360, 9);
  });

  it('reports a loss below break-even', () => {
    const result = calculateRoas({ revenue: 3000, spend: 2000, margin: 25 });
    expect(result.roas).toBe(1.5);
    expect(result.breakEven).toBe(4);
    expect(result.profit).toBe(-1250);
  });

  it('handles zero revenue and a 100% margin', () => {
    expect(calculateRoas({ ...base, revenue: 0 }).profit).toBe(-2000);
    expect(calculateRoas({ ...base, margin: 100 }).breakEven).toBe(1);
  });

  it('handles very large spend', () => {
    expect(calculateRoas({ revenue: 3e12, spend: 1e12, margin: 50 }).roas).toBe(3);
  });

  it.each<[Partial<Inputs>, string]>([
    [{ revenue: -1 }, 'Enter the revenue as zero or more.'],
    [{ revenue: Number.NaN }, 'Enter the revenue as zero or more.'],
    [{ spend: 0 }, 'Enter an ad spend greater than zero.'],
    [{ spend: -5 }, 'Enter an ad spend greater than zero.'],
    [{ margin: 0 }, 'Enter a profit margin above 0% and up to 100%.'],
    [{ margin: 100.5 }, 'Enter a profit margin above 0% and up to 100%.'],
    [{ revenue: 1e16 }, 'Those figures are too large to calculate.'],
  ])('rejects %o', (patch, message) => {
    expect(() => calculateRoas({ ...base, ...patch })).toThrow(message);
  });
});

describe('roasReadout', () => {
  it('gives the ratio, the percentage and a verdict', () => {
    const readout = roasReadout(base);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'A ROAS of 4.2×, above the break-even of 2.5×: the ads pay for themselves.',
    });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '4.2 : 1',
      '420%',
      '2.5×',
      '1,360.00',
    ]);
  });

  it('warns below break-even and calls exact break-even neutral', () => {
    expect(roasReadout({ revenue: 3000, spend: 2000, margin: 25 }).summary?.tone).toBe('warn');
    expect(roasReadout({ revenue: 5000, spend: 2000, margin: 40 }).summary).toEqual({
      tone: 'neutral',
      text: 'A ROAS of 2.5×, exactly at break-even.',
    });
  });

  it('does not call a loss that rounds to zero a loss', () => {
    // Profit is −0.0025: the verdict says break-even, so the figures must agree with it.
    const readout = roasReadout({ revenue: 99.995, spend: 50, margin: 50 });
    expect(readout.summary?.tone).toBe('neutral');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[3]).toEqual({
      label: 'Profit after ad spend',
      value: '0.00',
    });
    const rows = readout.sections[1];
    expect(rows?.kind === 'rows' && rows.rows[1]?.value).toBe('100.00 × 50% − 50.00 = 0.00');
  });
});
