import { describe, expect, it } from 'vitest';
import { calculateCtr, ctrReadout } from './logic';
import type { Inputs } from './options';

const base: Inputs = { solveFor: 'ctr', clicks: 250, impressions: 10_000, ctr: 2.5 };

describe('calculateCtr', () => {
  it('computes the rate', () => {
    expect(calculateCtr(base).ctr).toBe(2.5);
    // 1 click in 3 impressions is 33.333…%.
    expect(calculateCtr({ ...base, clicks: 1, impressions: 3 }).ctr).toBeCloseTo(33.3333333, 6);
    expect(calculateCtr({ ...base, clicks: 0 }).ctr).toBe(0);
  });

  it('solves for clicks and impressions', () => {
    expect(calculateCtr({ ...base, solveFor: 'clicks', clicks: Number.NaN, ctr: 4 }).clicks).toBe(
      400,
    );
    expect(
      calculateCtr({
        ...base,
        solveFor: 'impressions',
        impressions: Number.NaN,
        clicks: 50,
        ctr: 2,
      }).impressions,
    ).toBe(2500);
  });

  it('ignores the figure being solved for', () => {
    expect(calculateCtr({ ...base, ctr: -999 }).ctr).toBe(2.5);
  });

  it('handles very large counts', () => {
    expect(calculateCtr({ ...base, clicks: 3e12, impressions: 1e14 }).ctr).toBeCloseTo(3, 12);
  });

  it.each<[Partial<Inputs>, string]>([
    [{ impressions: 0 }, 'Enter a number of impressions greater than zero.'],
    [{ impressions: -5 }, 'Enter a number of impressions greater than zero.'],
    [{ impressions: 10.5 }, 'Impressions are a count: enter a whole number.'],
    [{ clicks: -1 }, 'Enter a number of clicks of zero or more.'],
    [{ clicks: 2.5 }, 'Clicks are a count: enter a whole number.'],
    [{ clicks: Number.NaN }, 'Enter a number of clicks of zero or more.'],
    [{ solveFor: 'clicks', ctr: -1 }, 'Enter a click-through rate of zero or more.'],
    [{ solveFor: 'impressions', ctr: 0 }, 'Enter a click-through rate greater than zero.'],
    [{ solveFor: 'impressions', clicks: 0 }, 'Enter a number of clicks greater than zero.'],
    [{ impressions: 1e16 }, 'Those figures are too large to calculate.'],
  ])('rejects %o', (patch, message) => {
    expect(() => calculateCtr({ ...base, ...patch })).toThrow(message);
  });
});

describe('ctrReadout', () => {
  it('leads with the rate and the impressions per click', () => {
    const readout = ctrReadout(base);
    expect(readout.summary?.text).toBe(
      'Clicks 250, impressions 10,000: a click-through rate of 2.5%.',
    );
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '250 ÷ 10,000 × 100 = 2.5%',
      '40 impressions',
    ]);
  });

  it('notes a fractional solved count', () => {
    const readout = ctrReadout({ ...base, solveFor: 'clicks', impressions: 1000, ctr: 3.33 });
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'The exact answer is 33.3. Counts are whole, so expect about 33.',
    });
  });

  it('warns about a rate over 100%', () => {
    const readout = ctrReadout({ ...base, clicks: 20, impressions: 10 });
    expect(
      readout.sections.some((section) => section.kind === 'note' && section.tone === 'warn'),
    ).toBe(true);
  });

  it('leaves out impressions per click when there are no clicks', () => {
    const rows = ctrReadout({ ...base, clicks: 0 }).sections.find((x) => x.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows).toHaveLength(1);
  });
});
