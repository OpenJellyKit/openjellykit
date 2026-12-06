import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  calculate,
  curveDescription,
  curveGeometry,
  formatProbability,
  solve,
  standardCdf,
  standardPdf,
  standardQuantile,
  standardUpper,
} from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);
const at = (patch: Partial<Inputs>): Inputs => ({ ...base, ...patch });

function close(actual: number, expected: number, relative = 1e-12) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(Math.abs(expected) * relative + 1e-300);
}

describe('standard normal functions', () => {
  // Reference values from R's pnorm / qnorm (double precision).
  it.each([
    [0, 0.5],
    [1, 0.8413447460685429],
    [-1, 0.15865525393145707],
    [1.96, 0.9750021048517795],
    [-1.96, 0.024997895148220435],
    [-3, 0.0013498980316300946],
    [-5, 2.866515718791939e-7],
    [-8, 6.22096057427178e-16],
    [-10, 7.619853024160527e-24],
    [-20, 2.7536241186062337e-89],
  ])('Φ(%s)', (z, expected) => {
    close(standardCdf(z), expected, 1e-12);
  });

  it('keeps the upper tail precise far out', () => {
    close(standardUpper(10), 7.619853024160527e-24, 1e-12);
    close(standardUpper(6), 9.865876450376946e-10, 1e-12);
  });

  it('saturates beyond the representable range', () => {
    expect(standardCdf(-40)).toBe(0);
    expect(standardCdf(40)).toBe(1);
    expect(standardCdf(-Infinity)).toBe(0);
    expect(standardCdf(Infinity)).toBe(1);
    expect(standardCdf(Number.NaN)).toBeNaN();
  });

  it('density', () => {
    close(standardPdf(0), 0.3989422804014327, 1e-15);
    close(standardPdf(1), 0.24197072451914337, 1e-15);
  });

  it.each([
    [0.5, 0],
    [0.975, 1.959963984540054],
    [0.95, 1.6448536269514722],
    [0.99, 2.3263478740408408],
    [0.01, -2.3263478740408408],
    [0.001, -3.090232306167813],
    [1e-10, -6.361340902404056],
    [0.9999999, 5.199337582192817],
  ])('Φ⁻¹(%s)', (p, expected) => {
    if (expected === 0) expect(Math.abs(standardQuantile(p))).toBeLessThan(1e-15);
    else close(standardQuantile(p), expected, 1e-9);
  });

  it('quantile and CDF are inverses across the range', () => {
    for (let z = -12; z <= 0.5; z += 0.37) {
      const p = standardCdf(z);
      if (p > 0 && p < 1) expect(Math.abs(standardQuantile(p) - z)).toBeLessThan(1e-7);
    }
  });

  it('quantile edges', () => {
    expect(standardQuantile(0)).toBe(-Infinity);
    expect(standardQuantile(1)).toBe(Infinity);
    expect(standardQuantile(-0.1)).toBeNaN();
    expect(standardQuantile(1.5)).toBeNaN();
  });
});

describe('solve', () => {
  it('area to the left: IQ 115 with mean 100 and sd 15 is one sd above', () => {
    const r = solve(base);
    close(r.probability, 0.8413447460685429);
    close(r.complement, 0.15865525393145707);
    expect(r.z).toEqual([1]);
  });

  it('area to the right', () => {
    const r = solve(at({ find: 'above', x: 130 }));
    close(r.probability, 0.022750131948179195);
    expect(r.z).toEqual([2]);
  });

  it('area between: the 68–95–99.7 rule', () => {
    close(solve(at({ find: 'between', lower: 85, upper: 115 })).probability, 0.6826894921370859);
    close(solve(at({ find: 'between', lower: 70, upper: 130 })).probability, 0.9544997361036416);
    close(solve(at({ find: 'between', lower: 55, upper: 145 })).probability, 0.9973002039367398);
  });

  it('a narrow range far out keeps its digits', () => {
    // Φ(-10) − Φ(-11)
    const r = solve(at({ mean: 0, sd: 1, find: 'between', lower: -11, upper: -10 }));
    close(r.probability, 7.619853024160527e-24 - 1.9106595744986828e-28, 1e-9);
    const right = solve(at({ mean: 0, sd: 1, find: 'between', lower: 10, upper: 11 }));
    close(right.probability, r.probability, 1e-9);
  });

  it('both tails', () => {
    const r = solve(at({ mean: 0, sd: 1, find: 'outside', lower: -1.96, upper: 1.96 }));
    close(r.probability, 0.04999579029644087);
    expect(r.regions).toHaveLength(2);
  });

  it('a range of zero width has zero probability', () => {
    expect(solve(at({ find: 'between', lower: 100, upper: 100 })).probability).toBe(0);
    expect(solve(at({ find: 'outside', lower: 100, upper: 100 })).probability).toBe(1);
  });

  it('inverse: the 97.5th percentile', () => {
    const r = solve(at({ find: 'value', percent: 97.5 }));
    close(r.values[0] ?? 0, 100 + 1.959963984540054 * 15, 1e-12);
  });

  it('works with negative and fractional parameters', () => {
    const r = solve(at({ mean: -2.5, sd: 0.5, find: 'below', x: -3 }));
    close(r.probability, 0.15865525393145707);
  });

  it('works with very large and very small scales', () => {
    close(solve(at({ mean: 1e12, sd: 1e9, x: 1e12 + 1e9 })).probability, 0.8413447460685429);
    close(
      solve(at({ mean: 1e-9, sd: 1e-12, x: 1e-9 + 1e-12 })).probability,
      0.8413447460685429,
      1e-6,
    );
  });

  it.each([
    [{ sd: 0 }, 'The standard deviation must be greater than zero.'],
    [{ sd: -1 }, 'The standard deviation must be greater than zero.'],
    [{ sd: Number.NaN }, 'Enter a standard deviation.'],
    [{ mean: Number.NaN }, 'Enter a mean.'],
    [{ x: Number.NaN }, 'Enter a value for x.'],
    [{ find: 'between' as const, lower: Number.NaN }, 'Enter both a lower and an upper value.'],
    [
      { find: 'between' as const, lower: 120, upper: 110 },
      'The lower value (a) must not be greater than the upper value (b).',
    ],
    [{ find: 'value' as const, percent: Number.NaN }, 'Enter a percentile.'],
    [
      { find: 'value' as const, percent: 0 },
      'The percentile must be greater than 0 and less than 100: at 0 and 100 the value is infinite.',
    ],
    [
      { find: 'value' as const, percent: 100 },
      'The percentile must be greater than 0 and less than 100: at 0 and 100 the value is infinite.',
    ],
  ])('refuses %o', (patch, message) => {
    expect(() => solve(at(patch))).toThrow(message);
  });
});

describe('formatting', () => {
  it('shows probabilities readably', () => {
    expect(formatProbability(0.8413447460685429)).toBe('0.841345');
    expect(formatProbability(2.866515718791939e-7)).toBe('2.8665 × 10^-7');
    expect(formatProbability(1 - 2.866515718791939e-7)).toBe('1 − 2.8665 × 10^-7');
    expect(formatProbability(0)).toBe('0');
    expect(formatProbability(1)).toBe('1');
  });
});

describe('calculate', () => {
  it('reads out the default question', () => {
    const r = calculate(base);
    expect(r.summary?.text).toBe('P(X ≤ 115) = 0.841345, which is 84.1345%.');
    const rows = r.sections.find((x) => x.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toContain(
      'z = (115 − 100) / 15',
    );
  });

  it('reads out the inverse', () => {
    const r = calculate(at({ find: 'value', percent: 95 }));
    expect(r.summary?.text).toBe('95% of the distribution lies below 124.672804.');
    const rows = r.sections.find((x) => x.kind === 'rows');
    const values = rows?.kind === 'rows' ? rows.rows.map((row) => row.value) : [];
    expect(values).toContain('70.60054 and 129.39946');
  });

  it('reads out a range and both tails', () => {
    expect(calculate(at({ find: 'between', lower: 85, upper: 115 })).summary?.text).toBe(
      'P(85 ≤ X ≤ 115) = 0.682689, which is 68.2689%.',
    );
    expect(calculate(at({ find: 'outside', lower: 85, upper: 115 })).summary?.text).toBe(
      'P(X ≤ 85 or X ≥ 115) = 0.317311, which is 31.7311%.',
    );
  });
});

describe('curve', () => {
  it('shades one region for a one-sided question and two for both tails', () => {
    expect(curveGeometry(base).shaded).toHaveLength(1);
    expect(curveGeometry(at({ find: 'outside', lower: 85, upper: 115 })).shaded).toHaveLength(2);
    expect(curveGeometry(base).ticks.map((t) => t.label)).toEqual([
      '55',
      '70',
      '85',
      '100',
      '115',
      '130',
      '145',
    ]);
  });

  it('widens the view for a value far out, but not without bound', () => {
    expect(curveGeometry(at({ x: 100 + 6 * 15 })).marks).toHaveLength(1);
    expect(curveGeometry(at({ x: 100 + 50 * 15 })).marks).toHaveLength(0);
    expect(curveGeometry(at({ find: 'above', x: 100 + 50 * 15 })).shaded).toHaveLength(0);
  });

  it('keeps every coordinate finite', () => {
    const c = curveGeometry(at({ find: 'value', percent: 0.0001 }));
    expect(c.line).not.toMatch(/NaN|Infinity/);
    expect(c.shaded.join('')).not.toMatch(/NaN|Infinity/);
  });

  it('describes itself', () => {
    expect(curveDescription(base)).toBe(
      'A bell curve centred on 100 with standard deviation 15; the shaded area is 84.1345% of the total.',
    );
  });
});
