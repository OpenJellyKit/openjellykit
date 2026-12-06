import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  combinations,
  combinationsWithRepetition,
  countReadout,
  permutations,
  permutationsWithRepetition,
  rangeProduct,
  shortForm,
} from './logic';
import { fields, type Inputs } from './options';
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

const run = (patch: Partial<Inputs>) => countReadout({ ...defaultValues(fields), ...patch });

function naiveFactorial(n: number): bigint {
  let f = 1n;
  for (let k = 2n; k <= BigInt(n); k++) f *= k;
  return f;
}

describe('counts', () => {
  it('matches textbook values', () => {
    expect(combinations(10, 3)).toBe(120n);
    expect(permutations(10, 3)).toBe(720n);
    expect(combinations(52, 5)).toBe(2598960n);
    expect(combinations(49, 6)).toBe(13983816n);
    expect(permutations(5, 5)).toBe(120n);
    expect(combinationsWithRepetition(5, 3)).toBe(35n);
    expect(permutationsWithRepetition(10, 4)).toBe(10000n);
    expect(combinations(100, 50)).toBe(100891344545564193334812497256n);
  });

  it('handles the boundaries', () => {
    expect(combinations(0, 0)).toBe(1n);
    expect(permutations(0, 0)).toBe(1n);
    expect(combinations(7, 0)).toBe(1n);
    expect(combinations(7, 7)).toBe(1n);
    expect(combinations(3, 5)).toBe(0n);
    expect(permutations(3, 5)).toBe(0n);
    expect(combinationsWithRepetition(3, 5)).toBe(21n);
    expect(combinationsWithRepetition(0, 0)).toBe(1n);
    expect(combinationsWithRepetition(0, 2)).toBe(0n);
    expect(permutationsWithRepetition(0, 0)).toBe(1n);
    expect(permutationsWithRepetition(0, 3)).toBe(0n);
    expect(rangeProduct(5n, 4n)).toBe(1n);
  });

  it('agrees with the factorial definitions and Pascal’s rule', () => {
    for (const [n, r] of [
      [20, 7],
      [33, 16],
      [60, 1],
      [61, 60],
    ] as const) {
      const f = naiveFactorial;
      expect(combinations(n, r)).toBe(f(n) / (f(r) * f(n - r)));
      expect(permutations(n, r)).toBe(f(n) / f(n - r));
      expect(combinations(n, r)).toBe(combinations(n - 1, r - 1) + combinations(n - 1, r));
    }
  });

  it('computes the largest allowed values exactly and quickly', () => {
    const start = performance.now();
    const middle = combinations(10_000, 5_000);
    expect(middle.toString().length).toBe(3009);
    expect(middle).toBe(combinations(9_999, 4_999) + combinations(9_999, 5_000));
    expect(permutationsWithRepetition(10_000, 10_000).toString().length).toBe(40_001);
    expect(permutations(10_000, 10_000)).toBe(naiveFactorial(10_000));
    expect(combinationsWithRepetition(10_000, 10_000)).toBe(combinations(19_999, 10_000));
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('countReadout', () => {
  it('shows all four counts and the chosen exact value', () => {
    const readout = run({});
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((x) => x.value)).toEqual([
      '120',
      '720',
      '220',
      '1,000',
    ]);
    expect(readout.summary?.text).toBe(s.summary('10', '3', '120', '720'));
    expect(readout.sections[1]).toEqual({
      kind: 'code',
      title: s.exactValue(s.nCr),
      text: '120',
      wrap: true,
    });
    const formulas = readout.sections[2];
    expect(formulas?.kind === 'rows' && formulas.rows.map((x) => x.value)).toEqual([
      'C(10, 3) = 10! / (3! × 7!) = 120',
      'P(10, 3) = 10! / 7! = 720',
      'C(10 + 3 - 1, 3) = 220',
      '10³ = 1,000',
    ]);
  });

  it('switches to scientific notation with a digit count for long values', () => {
    const readout = run({ n: 1000, r: 500, focus: 'nPr' });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: s.nCrStat,
      value: shortForm(combinations(1000, 500)),
      hint: s.digits('300'),
    });
    expect(shortForm(combinations(1000, 500))).toBe('2.702882409 × 10²⁹⁹');
    const code = readout.sections[1];
    expect(code?.kind === 'code' && code.text).toBe(permutations(1000, 500).toString());
  });

  it('explains r > n and r = 0', () => {
    expect(run({ n: 3, r: 5 }).sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: s.rOverN,
    });
    expect(run({ n: 3, r: 0 }).sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: s.emptyChoice,
    });
    expect(run({ n: 0, r: 2 }).sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: s.noItems,
    });
  });

  it('refuses bad input with a plain message', () => {
    expect(errorOf(() => run({ n: Number.NaN })).message).toBe(s.enterBoth);
    expect(errorOf(() => run({ r: 2.5 })).message).toBe(s.notWhole);
    expect(errorOf(() => run({ n: -1 })).message).toBe(s.negative);
    expect(errorOf(() => run({ n: 10_001 })).message).toBe(s.tooLarge('10,000'));
    expect(errorOf(() => run({ r: 1e300 })).message).toBe(s.tooLarge('10,000'));
  });
});
