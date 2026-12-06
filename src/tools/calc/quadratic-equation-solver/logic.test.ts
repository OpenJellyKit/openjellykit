import { describe, expect, it } from 'vitest';
import { rational } from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import { quadraticReadout, show, solveQuadratic } from './logic';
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

const solve = (a: number, b: number, c: number) => solveQuadratic({ a, b, c });

function rootsOf(a: number, b: number, c: number): string[] {
  const { solution } = solve(a, b, c);
  if (solution.kind === 'two') return solution.roots.map(show);
  if (solution.kind === 'one' || solution.kind === 'linear') return [show(solution.root)];
  return [];
}

describe('solveQuadratic', () => {
  it('finds rational roots exactly', () => {
    expect(rootsOf(2, -4, -6)).toEqual(['-1', '3']);
    expect(rootsOf(1, -3, 2)).toEqual(['1', '2']);
    expect(rootsOf(3, -1, 0)).toEqual(['0', '1/3']);
    expect(rootsOf(0.1, -0.3, 0.2)).toEqual(['1', '2']);
    expect(rootsOf(4, 0, -1)).toEqual(['-0.5', '0.5']);
  });

  it('finds a repeated root even where floating point would miss it', () => {
    expect(rootsOf(1, -2, 1)).toEqual(['1']);
    // 0.1x² + 0.2x + 0.1 has Δ = 0 exactly; in doubles 0.2² − 4·0.1·0.1 is not 0.
    expect(solve(0.1, 0.2, 0.1).solution.kind).toBe('one');
    expect(rootsOf(0.1, 0.2, 0.1)).toEqual(['-1']);
  });

  it('computes irrational roots without cancellation', () => {
    const sqrt2 = solve(1, 0, -2).solution;
    expect(sqrt2.kind === 'two' && sqrt2.roots[0].approx).toBeCloseTo(-Math.SQRT2, 15);
    expect(sqrt2.kind === 'two' && sqrt2.roots[1].approx).toBeCloseTo(Math.SQRT2, 15);
    // x² − 10⁸x + 1: the small root is 1e-8, which the textbook formula loses.
    const [small, large] = rootsOf(1, -1e8, 1);
    expect(small).toBe('1 × 10⁻⁸');
    expect(large).toBe('100000000');
  });

  it('finds complex roots', () => {
    const { solution } = solve(1, 2, 5);
    expect(solution).toMatchObject({ kind: 'complex', re: { approx: -1 }, im: { approx: 2 } });
    const irrational = solve(1, 0, 2).solution;
    expect(irrational.kind === 'complex' && irrational.im.approx).toBeCloseTo(Math.SQRT2, 14);
    const negativeA = solve(-1, 0, -4).solution;
    expect(negativeA.kind === 'complex' && negativeA.im.approx).toBe(2);
  });

  it('solves linear equations and explains degenerate ones', () => {
    expect(solve(0, 2, -6).solution).toMatchObject({
      kind: 'linear',
      root: { exact: rational(3n) },
    });
    const every = errorOf(() => solve(0, 0, 0));
    expect(every.message).toBe(s.everyX);
    expect(every.detail).toBe(s.everyXDetail);
    expect(errorOf(() => solve(0, 0, 5)).message).toBe(s.noSolution);
    expect(errorOf(() => solve(Number.NaN, 1, 1)).message).toBe(s.enterAll);
  });

  it('copes with extreme coefficients', () => {
    const { solution } = solve(1e-300, 1, 1e-300);
    expect(solution.kind === 'two' && solution.roots.map(show)).toEqual([
      '-1 × 10³⁰⁰',
      '-1 × 10⁻³⁰⁰',
    ]);
    expect(solve(1e-300, 1, 1e300).solution.kind).toBe('complex');
    const huge = solve(1e200, 3e200, 2e200).solution;
    expect(huge.kind === 'two' && huge.roots.map(show)).toEqual(['-2', '-1']);
  });
});

describe('quadraticReadout', () => {
  const base: Inputs = { a: 2, b: -4, c: -6 };

  it('writes out the working and the graph facts', () => {
    const readout = quadraticReadout(base);
    expect(readout.summary?.text).toBe(s.summaryTwo('-1', '3'));
    const steps = readout.sections.find((x) => x.kind === 'rows' && x.title === s.steps);
    expect(steps?.kind === 'rows' && steps.rows.map((row) => row.value)).toEqual([
      '(-4)² - 4 × 2 × (-6) = 64',
      'x = (4 ± √64) / 4',
    ]);
    const graph = readout.sections.find((x) => x.kind === 'rows' && x.title === s.properties);
    expect(graph?.kind === 'rows' && graph.rows.map((row) => row.value)).toEqual([
      'x = 1',
      '(0, -6)',
      s.upward,
      '2(x + 1)(x - 3)',
    ]);
  });

  it('summarises repeated, complex and linear cases', () => {
    expect(quadraticReadout({ a: 1, b: -2, c: 1 }).summary?.text).toBe(s.summaryOne('1'));
    expect(quadraticReadout({ a: 1, b: 2, c: 5 }).summary?.text).toBe(
      s.summaryComplex('-1 - 2i', '-1 + 2i'),
    );
    expect(quadraticReadout({ a: 0, b: 2, c: -6 }).summary?.text).toBe(s.summaryLinear('3'));
  });

  it('shows a fraction with its decimal', () => {
    const readout = quadraticReadout({ a: 3, b: -1, c: 0 });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[1]).toEqual({
      label: s.root2,
      value: '1/3',
      hint: s.approximately('0.333333333333333'),
    });
  });
});
