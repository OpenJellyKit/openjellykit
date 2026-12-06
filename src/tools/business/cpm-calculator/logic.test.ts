import { describe, expect, it } from 'vitest';
import { calculateCpm, cpmReadout } from './logic';
import type { Inputs } from './options';

const base: Inputs = { solveFor: 'cpm', spend: 750, impressions: 300_000, cpm: 2.5 };

describe('calculateCpm', () => {
  it('computes the cost per thousand', () => {
    expect(calculateCpm(base).cpm).toBe(2.5);
    expect(calculateCpm({ ...base, spend: 1, impressions: 1 }).cpm).toBe(1000);
    expect(calculateCpm({ ...base, spend: 0 }).cpm).toBe(0);
  });

  it('solves for impressions and spend', () => {
    expect(
      calculateCpm({ ...base, solveFor: 'impressions', spend: 1000, cpm: 4 }).impressions,
    ).toBe(250_000);
    expect(
      calculateCpm({ ...base, solveFor: 'spend', impressions: 1_500_000, cpm: 6.2 }).spend,
    ).toBeCloseTo(9300, 9);
    expect(calculateCpm({ ...base, solveFor: 'spend', impressions: 0, cpm: 6 }).spend).toBe(0);
  });

  it('handles a billion impressions', () => {
    expect(calculateCpm({ ...base, spend: 3_000_000, impressions: 1e9 }).cpm).toBe(3);
  });

  it.each<[Partial<Inputs>, string]>([
    [{ spend: -1 }, 'Enter an ad spend of zero or more.'],
    [{ impressions: 0 }, 'Enter a number of impressions greater than zero.'],
    [{ impressions: 99.5 }, 'Impressions are a count: enter a whole number.'],
    [{ solveFor: 'spend', impressions: -1 }, 'Enter a number of impressions of zero or more.'],
    [{ solveFor: 'spend', cpm: Number.NaN }, 'Enter a CPM of zero or more.'],
    [{ solveFor: 'impressions', cpm: 0 }, 'Enter a CPM greater than zero.'],
    [
      { solveFor: 'impressions', spend: 1e15, cpm: 0.001 },
      'Those figures are too large to calculate.',
    ],
  ])('rejects %o', (patch, message) => {
    expect(() => calculateCpm({ ...base, ...patch })).toThrow(message);
  });
});

describe('cpmReadout', () => {
  it('states the CPM, the formula and the cost of one view', () => {
    const readout = cpmReadout(base);
    expect(readout.summary?.text).toBe('Spend 750.00 for 300,000 impressions: a CPM of 2.5.');
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '750.00 ÷ 300,000 × 1,000 = 2.5',
      '0.0025',
    ]);
  });

  it('notes the whole impressions a budget buys', () => {
    const readout = cpmReadout({ ...base, solveFor: 'impressions', spend: 10, cpm: 3 });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'The exact answer is 3,333.33 impressions. The budget pays for 3,333 whole impressions.',
    });
  });
});
