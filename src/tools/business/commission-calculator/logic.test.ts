import { describe, expect, it } from 'vitest';
import { calculateCommission, commissionReadout, parseTiers } from './logic';
import type { Inputs } from './options';

const base: Inputs = {
  sales: 120_000,
  structure: 'tiered',
  rate: 5,
  tiers: '0: 2\n50,000: 4\n100,000: 6',
  method: 'marginal',
  basePay: 0,
};

describe('parseTiers', () => {
  it('reads amounts with separators, decimals and optional percent signs', () => {
    expect(parseTiers(' 0 : 2.5%\n\n1,000,000.50:3\r\n2000000: 10 ')).toEqual([
      { from: 0, rate: 2.5 },
      { from: 1_000_000.5, rate: 3 },
      { from: 2_000_000, rate: 10 },
    ]);
  });

  it.each([
    ['', 'Enter at least one tier'],
    ['  \n \n', 'Enter at least one tier'],
    ['0 - 5', 'Line 1 (“0 - 5”) is not a tier.'],
    ['0: 5\nfifty: 4', 'Line 2 (“fifty: 4”) is not a tier.'],
    ['0: -5', 'Line 1 (“0: -5”) is not a tier.'],
    ['1,00: 5', 'is not a tier'],
    ['0: 101', 'The rate on line 1 must be from 0 to 100%.'],
    ['0: 5\n0: 6', 'The tier on line 2 must start at a higher amount'],
    ['100: 5\n50: 6', 'The tier on line 2 must start at a higher amount'],
    ['1e9: 5', 'is not a tier'],
    ['10000000000000000: 5', 'Those amounts are too large to calculate.'],
    [Array.from({ length: 51 }, (_, i) => `${i}: 1`).join('\n'), 'Enter 50 tiers or fewer.'],
    ['0: 1\n'.repeat(500), 'The tier list is too long.'],
    ['０: 5', 'is not a tier'],
    ['__proto__: 5', 'is not a tier'],
  ])('rejects %j', (text, message) => {
    expect(() => parseTiers(text)).toThrow(message);
  });
});

describe('calculateCommission', () => {
  it('applies each rate to its own slice of sales', () => {
    // 50,000 × 2% + 50,000 × 4% + 20,000 × 6% = 1,000 + 2,000 + 1,200.
    const result = calculateCommission(base);
    expect(result.commission).toBe(4200);
    expect(result.lines.map((line) => line.counted)).toEqual([50_000, 50_000, 20_000]);
    expect(result.effectiveRate).toBeCloseTo(0.035, 12);
  });

  it('applies the highest tier reached to all sales', () => {
    const result = calculateCommission({ ...base, method: 'whole' });
    expect(result.commission).toBe(7200);
    expect(result.lines.map((line) => line.counted)).toEqual([0, 0, 120_000]);
    // A threshold counts as reached when sales equal it exactly.
    expect(calculateCommission({ ...base, method: 'whole', sales: 50_000 }).commission).toBe(2000);
  });

  it('pays nothing below the first tier', () => {
    const quota = { ...base, tiers: '10,000: 10' };
    expect(calculateCommission({ ...quota, sales: 9999 }).commission).toBe(0);
    expect(calculateCommission({ ...quota, sales: 15_000 }).commission).toBe(500);
    expect(calculateCommission({ ...quota, sales: 9999, method: 'whole' }).commission).toBe(0);
  });

  it('pays a flat rate and adds base pay', () => {
    const result = calculateCommission({ ...base, structure: 'flat', basePay: 30_000 });
    expect(result.commission).toBe(6000);
    expect(result.total).toBe(36_000);
  });

  it('handles zero sales and huge sales', () => {
    expect(calculateCommission({ ...base, sales: 0 })).toMatchObject({
      commission: 0,
      effectiveRate: 0,
    });
    expect(calculateCommission({ ...base, sales: 1e15 }).commission).toBeCloseTo(
      1000 + 2000 + (1e15 - 100_000) * 0.06,
      0,
    );
  });

  it('ignores the tier text when the plan is flat', () => {
    expect(calculateCommission({ ...base, structure: 'flat', tiers: 'nonsense' }).commission).toBe(
      6000,
    );
  });

  it.each([
    [{ ...base, sales: -1 }, 'Enter sales of zero or more.'],
    [{ ...base, sales: Number.NaN }, 'Enter sales of zero or more.'],
    [{ ...base, basePay: -1 }, 'Enter base pay of zero or more.'],
    [{ ...base, sales: 2e15 }, 'Those amounts are too large to calculate.'],
    [{ ...base, structure: 'flat' as const, rate: 101 }, 'Enter a commission rate from 0 to 100%.'],
  ])('rejects %o', (inputs, message) => {
    expect(() => calculateCommission(inputs)).toThrow(message);
  });
});

describe('commissionReadout', () => {
  it('summarises total pay and lists every tier', () => {
    const readout = commissionReadout({ ...base, basePay: 2000 });
    expect(readout.summary?.text).toBe('Total pay is 6,200.00, of which 4,200.00 is commission.');
    const table = readout.sections.find((part) => part.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['0.00 to 50,000.00', '2%', '50,000.00', '1,000.00'],
      ['50,000.00 to 100,000.00', '4%', '50,000.00', '2,000.00'],
      ['100,000.00 and up', '6%', '20,000.00', '1,200.00'],
    ]);
  });

  it('warns about the cliff in whole-sales plans and explains a quota', () => {
    const tones = commissionReadout({ ...base, method: 'whole', tiers: '5,000: 3' })
      .sections.filter((part) => part.kind === 'note')
      .map((part) => part.kind === 'note' && part.tone);
    expect(tones).toEqual(['info', 'warn']);
  });

  it('shows no table for a flat rate', () => {
    const kinds = commissionReadout({ ...base, structure: 'flat' }).sections.map((p) => p.kind);
    expect(kinds).toEqual(['stats']);
  });
});
