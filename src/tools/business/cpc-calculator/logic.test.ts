import { describe, expect, it } from 'vitest';
import { calculateCpc, cpcReadout } from './logic';
import type { Inputs } from './options';

const base: Inputs = { solveFor: 'cpc', spend: 1200, clicks: 800, cpc: 1.5 };

describe('calculateCpc', () => {
  it('computes the average cost per click', () => {
    expect(calculateCpc(base).cpc).toBe(1.5);
    expect(calculateCpc({ ...base, spend: 10, clicks: 3 }).cpc).toBeCloseTo(3.3333333, 6);
    expect(calculateCpc({ ...base, spend: 0 }).cpc).toBe(0);
  });

  it('solves for spend and clicks', () => {
    expect(calculateCpc({ ...base, solveFor: 'spend', clicks: 500, cpc: 0.42 }).spend).toBeCloseTo(
      210,
      10,
    );
    expect(calculateCpc({ ...base, solveFor: 'clicks', spend: 1000, cpc: 2.5 }).clicks).toBe(400);
    expect(calculateCpc({ ...base, solveFor: 'clicks', spend: 0, cpc: 2.5 }).clicks).toBe(0);
  });

  it('handles a large budget at a tiny price', () => {
    expect(calculateCpc({ ...base, solveFor: 'clicks', spend: 1e9, cpc: 0.01 }).clicks).toBeCloseTo(
      1e11,
      0,
    );
  });

  it.each<[Partial<Inputs>, string]>([
    [{ spend: -1 }, 'Enter an ad spend of zero or more.'],
    [{ spend: Number.NaN }, 'Enter an ad spend of zero or more.'],
    [{ clicks: 0 }, 'Enter a number of clicks greater than zero.'],
    [{ clicks: 1.5 }, 'Clicks are a count: enter a whole number.'],
    [{ solveFor: 'spend', clicks: -2 }, 'Enter a number of clicks of zero or more.'],
    [{ solveFor: 'spend', cpc: -0.1 }, 'Enter a cost per click of zero or more.'],
    [{ solveFor: 'clicks', cpc: 0 }, 'Enter a cost per click greater than zero.'],
    [{ spend: 2e15 }, 'Those figures are too large to calculate.'],
  ])('rejects %o', (patch, message) => {
    expect(() => calculateCpc({ ...base, ...patch })).toThrow(message);
  });
});

describe('cpcReadout', () => {
  it('states the cost per click and the formula', () => {
    const readout = cpcReadout(base);
    expect(readout.summary?.text).toBe(
      'Spend 1,200.00 over 800 clicks: an average cost per click of 1.5.',
    );
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '1,200.00 ÷ 800 = 1.5',
      '66.67',
    ]);
  });

  it('keeps sub-cent precision', () => {
    const readout = cpcReadout({ ...base, spend: 1, clicks: 300 });
    expect(readout.summary?.text).toContain('0.0033');
  });

  it('notes the whole clicks a budget buys', () => {
    const readout = cpcReadout({ ...base, solveFor: 'clicks', spend: 100, cpc: 3 });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'The exact answer is 33.33 clicks. The budget pays for 33 whole clicks.',
    });
  });
});
