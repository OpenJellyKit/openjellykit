import { describe, expect, it } from 'vitest';
import { formatFraction } from '@/engines/rational';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import {
  parseAugmented,
  parseEquations,
  solveReadout,
  solveSystem,
  stepsText,
  unknownName,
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

const run = (patch: Partial<Inputs>) => solveReadout({ ...defaultValues(fields), ...patch });

function solve(text: string) {
  const system = parseEquations(text);
  return { system, ...solveSystem(system) };
}

function values(text: string): Record<string, string> {
  const { system, solution } = solve(text);
  if (solution.kind !== 'unique') throw new Error(`expected one solution, got ${solution.kind}`);
  return Object.fromEntries(system.names.map((n, i) => [n, formatFraction(solution.values[i]!)]));
}

function rowsOf(readout: Readout, title: string) {
  const section = readout.sections.find((x) => x.kind === 'rows' && x.title === title);
  return section?.kind === 'rows' ? section.rows.map((r) => [r.label, r.value]) : [];
}

describe('parseEquations', () => {
  it('reads terms on both sides, in any order, with fractions and decimals', () => {
    const { names, augmented } = parseEquations('2x + 3y = 7\ny - 1/2x + 4 = 0.5z\nz = x');
    expect(names).toEqual(['x', 'y', 'z']);
    expect(augmented.map((r) => r.map(formatFraction))).toEqual([
      ['2', '3', '0', '7'],
      ['-1/2', '1', '-1/2', '-4'],
      ['-1', '0', '1', '0'],
    ]);
  });

  it('accepts multiplication signs, Unicode minus, x/2 and non-Latin names', () => {
    const { names, augmented } = parseEquations('3*a − 2·b + c/2 = 1; α + 2 × β = 0');
    expect(names).toEqual(['a', 'b', 'c', 'α', 'β']);
    expect(augmented[0]!.map(formatFraction)).toEqual(['3', '-2', '1/2', '0', '0', '1']);
    expect(parseEquations('x1 + x2 = 3').names).toEqual(['x1', 'x2']);
    expect(parseEquations('x + x + x = 3').augmented[0]!.map(formatFraction)).toEqual(['3', '3']);
    const spaced = parseEquations('3 / 4 x + 2 * y / 3 = 1');
    expect(spaced.augmented[0]!.map(formatFraction)).toEqual(['3/4', '2/3', '1']);
  });

  it('refuses spaces and signs that would glue unknowns or numbers together', () => {
    // These used to read as unknowns named x2 and xy, and as the number 23.
    expect(errorOf(() => parseEquations('x * 2 = 4')).message).toBe(s.badTerm(1, 'x * 2'));
    expect(errorOf(() => parseEquations('2*x*y = 4')).message).toBe(s.badTerm(1, '2*x*y'));
    expect(errorOf(() => parseEquations('x  y = 4')).message).toBe(s.badTerm(1, 'x y'));
    expect(errorOf(() => parseEquations('x = 2 3')).message).toBe(s.badTerm(1, '2 3'));
    expect(errorOf(() => parseEquations('x = 2 × 3')).message).toBe(s.badTerm(1, '2 × 3'));
  });

  it('explains what it cannot read', () => {
    expect(errorOf(() => parseEquations('')).message).toBe(s.noEquations);
    expect(errorOf(() => parseEquations('x + y')).message).toBe(s.equals(1));
    expect(errorOf(() => parseEquations('x = 1\nx = y = 2')).message).toBe(s.equals(2));
    expect(errorOf(() => parseEquations('x + = 2')).message).toBe(s.badTerm(1, '+'));
    expect(errorOf(() => parseEquations('2(x + y) = 4')).message).toBe(s.badTerm(1, '2(x'));
    const power = errorOf(() => parseEquations('x^2 = 4'));
    expect(power.message).toBe(s.badTerm(1, 'x^2'));
    expect(power.detail).toBe(s.termForms);
    expect(errorOf(() => parseEquations('x/0 = 1')).message).toBe(s.badTerm(1, 'x/0'));
    expect(errorOf(() => parseEquations('/2x = 1')).message).toBe(s.badTerm(1, '/2x'));
    expect(errorOf(() => parseEquations(' = 4')).message).toBe(s.emptySide(1));
    expect(errorOf(() => parseEquations('1 = 2')).message).toBe(s.noUnknowns);
    expect(errorOf(() => parseEquations('1234567890123456x = 1')).message).toBe(s.numberTooLong(1));
    const many = Array.from({ length: 11 }, (_, i) => `x${i} = 1`).join('\n');
    expect(errorOf(() => parseEquations(many)).message).toBe(s.tooManyEquations(10));
    const wide = `${Array.from({ length: 11 }, (_, i) => `v${i}`).join(' + ')} = 1`;
    expect(errorOf(() => parseEquations(wide)).message).toBe(s.tooManyUnknowns(10));
    expect(errorOf(() => parseEquations('😀 = 1')).message).toBe(s.badTerm(1, '😀'));
  });
});

describe('solveSystem', () => {
  it('solves known systems exactly', () => {
    expect(values('2x + y - z = 8\n-3x - y + 2z = -11\n-2x + y + 2z = -3')).toEqual({
      x: '2',
      y: '3',
      z: '-1',
    });
    expect(values('x + y = 10\nx - y = 2')).toEqual({ x: '6', y: '4' });
    expect(values('3x = 1')).toEqual({ x: '1/3' });
    expect(values('0.1x + 0.2y = 0.3\n0.3x - 0.1y = 0.2')).toEqual({ x: '1', y: '1' });
    // Overdetermined but consistent.
    expect(values('x = 1\ny = 2\nx + y = 3')).toEqual({ x: '1', y: '2' });
  });

  it('gives the general solution of an underdetermined system', () => {
    const { solution } = solve('x + 2y + 3z = 6\n2x + 4y + 6z = 12');
    expect(solution.kind).toBe('infinite');
    const readout = run({ equations: 'x + y + z = 6\nx - y = 0' });
    expect(readout.summary?.text).toBe(s.summaryInfinite(1));
    expect(rowsOf(readout, s.general)).toEqual([
      ['x', '3 - 1/2z'],
      ['y', '3 - 1/2z'],
      ['z', s.freeValue],
    ]);
    expect(rowsOf(run({ equations: 'x - y = 0' }), s.general)).toEqual([
      ['x', 'y'],
      ['y', s.freeValue],
    ]);
  });

  it('detects inconsistent systems and shows the contradiction', () => {
    const { solution, rankA, rankAugmented } = solve('x + y = 1\nx + y = 2');
    expect(solution.kind).toBe('none');
    expect([rankA, rankAugmented]).toEqual([1, 2]);
    const readout = run({ equations: 'x + y = 1\n2x + 2y = 5' });
    expect(readout.summary).toEqual({ tone: 'warn', text: s.summaryNone });
    expect(readout.sections[0]).toEqual({
      kind: 'note',
      tone: 'warn',
      text: s.contradiction('[ 0  0 | 3 ]'),
    });
  });

  it('solves a 10 × 10 system quickly and exactly', () => {
    // Hilbert-like system whose solution is all ones.
    const lines = Array.from({ length: 10 }, (_, i) => {
      const terms = Array.from({ length: 10 }, (_, j) => `1/${i + j + 1}x${j}`).join(' + ');
      let total = 0n;
      let den = 1n;
      for (let j = 0; j < 10; j++) {
        const d = BigInt(i + j + 1);
        total = total * d + den;
        den *= d;
      }
      return `${terms} = ${total}/${den}`;
    });
    const start = performance.now();
    const solved = values(lines.join('\n'));
    expect(Object.values(solved)).toEqual(Array(10).fill('1'));
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('augmented matrix mode', () => {
  it('names the unknowns x₁ … and solves', () => {
    expect(unknownName(1)).toBe('x₁');
    expect(unknownName(10)).toBe('x₁₀');
    const readout = run({ mode: 'matrix', matrix: '1 1 10\n1 -1 2' });
    expect(readout.summary?.text).toBe(s.summaryUnique('x₁ = 6, x₂ = 4'));
    expect(parseAugmented('1 2 3 4 5 6 7 8 9 10 11').names).toHaveLength(10);
  });

  it('refuses a matrix with no right-hand side, or too many rows', () => {
    expect(errorOf(() => parseAugmented('1\n2')).message).toBe(s.matrixTooNarrow);
    expect(errorOf(() => parseAugmented(Array(11).fill('1 2').join('\n'))).message).toBe(
      s.tooManyEquations(10),
    );
    const bad = errorOf(() => parseAugmented('1 x'));
    expect(bad.message).toBe(s.inMatrix);
    expect(bad.detail).toContain('“x”');
  });
});

describe('steps', () => {
  it('lists each row operation with the matrix after it', () => {
    const system = parseEquations('2y = 4\nx + y = 3');
    const { steps } = solveSystem(system);
    expect(stepsText(system, steps, 'fraction')).toBe(
      [
        `${s.start}\n[ 0  2 | 4 ]\n[ 1  1 | 3 ]`,
        `${s.stepSwap(1, 2)}\n[ 1  1 | 3 ]\n[ 0  2 | 4 ]`,
        `${s.stepScale(2, '1/2')}\n[ 1  1 | 3 ]\n[ 0  1 | 2 ]`,
        `${s.stepSubtractRow(1, 2)}\n[ 1  0 | 1 ]\n[ 0  1 | 2 ]`,
      ].join('\n\n'),
    );
    const done = parseEquations('x = 1');
    expect(stepsText(done, solveSystem(done).steps, 'fraction')).toBe(
      `${s.start}\n[ 1 | 1 ]\n\n${s.noSteps}`,
    );
  });

  it('describes multiples and shows decimals when asked', () => {
    const readout = run({ equations: 'x + y = 1\n3x + y = 2', style: 'decimal' });
    const code = readout.sections.find((x) => x.kind === 'code');
    expect(code?.kind === 'code' && code.text).toContain(s.stepSubtract(2, '3', 1));
    expect(readout.summary?.text).toBe(s.summaryUnique('x = 0.5, y = 0.5'));
    expect(readout.sections.at(-1)).toEqual({ kind: 'note', tone: 'info', text: s.roundedNote(6) });
  });
});
