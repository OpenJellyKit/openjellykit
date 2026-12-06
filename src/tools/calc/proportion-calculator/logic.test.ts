import { describe, expect, it } from 'vitest';
import { rational } from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import { proportionReadout, show, solveProportion } from './logic';
import type { Inputs } from './options';
import { s } from './strings';

function errorOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const base: Inputs = { unknown: 'd', a: 3, b: 4, c: 9, d: 12 };

describe('solveProportion', () => {
  it('solves for every position', () => {
    expect(solveProportion({ ...base, unknown: 'd', d: Number.NaN }).value).toEqual(rational(12n));
    expect(solveProportion({ ...base, unknown: 'c' }).value).toEqual(rational(9n));
    expect(solveProportion({ ...base, unknown: 'b' }).value).toEqual(rational(4n));
    expect(solveProportion({ ...base, unknown: 'a' }).value).toEqual(rational(3n));
  });

  it('is exact for decimals and negatives', () => {
    expect(solveProportion({ unknown: 'd', a: 0.1, b: 0.3, c: 1, d: 0 }).value).toEqual(
      rational(3n),
    );
    expect(solveProportion({ unknown: 'c', a: -2, b: 5, c: 0, d: 7 }).value).toEqual(
      rational(-14n, 5n),
    );
    expect(solveProportion({ unknown: 'd', a: 3, b: 7, c: 1, d: 0 }).value).toEqual(
      rational(7n, 3n),
    );
    expect(solveProportion({ unknown: 'd', a: 1e-12, b: 1, c: 1e12, d: 0 }).value).toEqual(
      rational(10n ** 24n),
    );
  });

  it('ignores whatever is in the unknown box', () => {
    expect(solveProportion({ ...base, d: 999 }).value).toEqual(rational(12n));
  });

  it('explains impossible and undetermined cases', () => {
    expect(errorOf(() => solveProportion({ ...base, a: Number.NaN })).message).toBe(s.enterAll);
    expect(errorOf(() => solveProportion({ ...base, unknown: 'a', b: 0 })).message).toBe(
      s.zeroDenominator,
    );
    expect(errorOf(() => solveProportion({ ...base, unknown: 'c', d: 0 })).message).toBe(
      s.zeroDenominator,
    );
    const any = errorOf(() => solveProportion({ unknown: 'd', a: 0, b: 5, c: 0, d: 1 }));
    expect(any.message).toBe(s.anyValue);
    expect(any.detail).toBe(s.anyValueDetail);
    expect(errorOf(() => solveProportion({ unknown: 'd', a: 0, b: 5, c: 2, d: 1 })).message).toBe(
      s.noSolution,
    );
    expect(errorOf(() => solveProportion({ unknown: 'd', a: 2, b: 5, c: 0, d: 1 })).message).toBe(
      s.noSolution,
    );
    expect(errorOf(() => solveProportion({ unknown: 'b', a: 0, b: 1, c: 3, d: 4 })).message).toBe(
      s.noSolution,
    );
  });
});

describe('show', () => {
  it('prints exact decimals in full and rounds the rest', () => {
    expect(show(rational(3n, 4n))).toEqual({ text: '0.75', exact: true });
    expect(show(rational(-7n, 3n))).toEqual({ text: '−2.3333333333', exact: false });
    expect(show(rational(1n, 2n ** 20n)).exact).toBe(true);
  });
});

describe('proportionReadout', () => {
  it('writes out the steps', () => {
    const readout = proportionReadout(base);
    expect(readout.summary?.text).toBe('D = 12');
    const steps = readout.sections[1];
    expect(steps?.kind === 'rows' && steps.rows.map((row) => row.value)).toEqual([
      '3 / 4 = 9 / D',
      '3 × D = 4 × 9',
      'D = 36 / 3 = 12',
      '3 / 4 = 9 / 12 = 0.75',
    ]);
  });

  it('gives the exact fraction beside a rounded answer', () => {
    const readout = proportionReadout({ unknown: 'b', a: 7, b: 0, c: 3, d: 1 });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: s.answer,
      value: 'B = 2.3333333333',
      hint: s.exactly('7/3'),
    });
  });
});
