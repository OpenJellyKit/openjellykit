import { describe, expect, it } from 'vitest';
import { rational } from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { calculate, formatEigenvalue, formatPolynomial } from './logic';
import { defaultValues } from '@/lib/fields';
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

const run = (patch: Partial<Inputs>) => calculate({ ...defaultValues(fields), ...patch });

function codeOf(readout: Readout): string {
  const section = readout.sections.find((x) => x.kind === 'code');
  return section?.kind === 'code' ? section.text : '';
}

function stat(readout: Readout, label: string): string | undefined {
  for (const section of readout.sections) {
    if (section.kind !== 'stats') continue;
    const found = section.stats.find((x) => x.label === label);
    if (found) return found.value;
  }
  return undefined;
}

function table(readout: Readout): string[][] {
  const section = readout.sections.find((x) => x.kind === 'table');
  return section?.kind === 'table' ? section.rows : [];
}

describe('matrix arithmetic', () => {
  it('multiplies the sample matrices', () => {
    const readout = run({});
    expect(codeOf(readout)).toBe('[  2  -1   4 ]\n[ -4   2  -3 ]\n[  6  -1   2 ]');
    expect(readout.summary?.text).toBe(s.summaryMatrix(3, 3));
  });

  it('adds, subtracts, transposes and raises to powers', () => {
    expect(codeOf(run({ operation: 'add', a: '1 2\n3 4', b: '1/2 0\n0 1/2' }))).toBe(
      '[ 3/2    2 ]\n[   3  9/2 ]',
    );
    expect(codeOf(run({ operation: 'subtract', a: '1 2', b: '1 2' }))).toBe('[ 0  0 ]');
    expect(codeOf(run({ operation: 'transpose', a: '1 2 3' }))).toBe('[ 1 ]\n[ 2 ]\n[ 3 ]');
    expect(codeOf(run({ operation: 'power', a: '1 1\n1 0', exponent: 20 }))).toBe(
      '[ 10946  6765 ]\n[  6765  4181 ]',
    );
    expect(codeOf(run({ operation: 'power', a: '5 7\n1 1', exponent: 0 }))).toBe(
      '[ 1  0 ]\n[ 0  1 ]',
    );
  });

  it('shows decimals when asked, with a note that they are rounded', () => {
    const readout = run({ operation: 'inverse', a: '3 0\n0 7', style: 'decimal' });
    expect(codeOf(readout)).toBe('[ 0.333333         0 ]\n[        0  0.142857 ]');
    expect(readout.sections.some((x) => x.kind === 'note' && x.text === s.roundedNote(6))).toBe(
      true,
    );
  });

  it('inverts exactly and reports the determinant', () => {
    const readout = run({ operation: 'inverse', a: '4 7\n2 6' });
    expect(codeOf(readout)).toBe('[  3/5  -7/10 ]\n[ -1/5    2/5 ]');
    expect(stat(readout, s.determinant)).toBe('10');
  });

  it('refuses impossible operations with a clear reason', () => {
    expect(errorOf(() => run({ operation: 'inverse', a: '1 2\n2 4' })).message).toBe(
      'This matrix has no inverse: its determinant is 0.',
    );
    expect(errorOf(() => run({ operation: 'multiply', a: '1 2 3', b: '1 2' })).message).toContain(
      'A has 3',
    );
    const bad = errorOf(() => run({ operation: 'add', b: '1 x' }));
    expect(bad.message).toBe(s.inMatrix('B'));
    expect(bad.detail).toContain('“x”');
    expect(errorOf(() => run({ a: '' })).message).toBe(s.inMatrix('A'));
    expect(errorOf(() => run({ operation: 'power', exponent: 21 })).message).toBe(
      s.badExponent(20),
    );
    expect(errorOf(() => run({ operation: 'power', exponent: 1.5 })).message).toBe(
      s.badExponent(20),
    );
    expect(errorOf(() => run({ operation: 'determinant', a: '1 2 3' })).message).toContain('1×3');
  });

  it('ignores matrix B when the operation only uses A', () => {
    expect(codeOf(run({ operation: 'transpose', a: '1 2', b: 'not a matrix' }))).toBe(
      '[ 1 ]\n[ 2 ]',
    );
  });
});

describe('determinant and rank', () => {
  it('gives exact determinants, also as a decimal for fractions', () => {
    const readout = run({ operation: 'determinant', a: '1 1/2 1/3\n1/2 1/3 1/4\n1/3 1/4 1/5' });
    expect(readout.summary?.text).toBe(s.summaryDeterminant('1/2160'));
    const section = readout.sections[0];
    expect(section?.kind === 'stats' && section.stats[0]?.hint).toBe('0.000463');
    expect(stat(run({ operation: 'determinant', a: '1 2 3\n4 5 6\n7 8 9' }), s.determinant)).toBe(
      '0',
    );
    expect(stat(run({ operation: 'determinant' }), s.determinant)).toBe('4');
  });

  it('reports rank and nullity', () => {
    const readout = run({ operation: 'rank', a: '1 2 3\n2 4 6' });
    expect(stat(readout, s.rank)).toBe('1');
    expect(stat(readout, s.nullity)).toBe('2');
    expect(readout.sections[1]).toEqual({
      kind: 'note',
      tone: 'info',
      text: s.notFullRank(1, 2, 3),
    });
  });
});

describe('eigenvalues', () => {
  it('lists exact eigenvalues with whole-number eigenvectors', () => {
    const readout = run({ operation: 'eigen', a: '2 1\n1 2' });
    expect(table(readout)).toEqual([
      ['1', '1', s.exact, '(1, -1)'],
      ['3', '1', s.exact, '(1, 1)'],
    ]);
    expect(readout.summary?.text).toBe(s.summaryEigen(2));
  });

  it('gives multiplicity and every eigenvector of a repeated eigenvalue', () => {
    expect(table(run({ operation: 'eigen', a: '2 0 0\n0 2 0\n0 0 5' }))).toEqual([
      ['2', '2', s.exact, '(1, 0, 0), (0, 1, 0)'],
      ['5', '1', s.exact, '(0, 0, 1)'],
    ]);
    expect(table(run({ operation: 'eigen', a: '1 1\n0 1' }))).toEqual([
      ['1', '2', s.exact, '(1, 0)'],
    ]);
  });

  it('rounds irrational and shows complex eigenvalues', () => {
    const rows = table(run({ operation: 'eigen' }));
    expect(rows.map((r) => r[0])).toEqual(['0.585786437626905', '2', '3.4142135623731']);
    expect(rows[0]?.[2]).toBe(s.rounded);
    expect(rows[0]?.[3]).toBe(s.noVector);
    expect(table(run({ operation: 'eigen', a: '1 -2\n2 1' })).map((r) => r[0])).toEqual([
      '1 + 2i',
      '1 − 2i',
    ]);
    expect(table(run({ operation: 'eigen', a: '0 -1\n1 0' })).map((r) => r[0])).toEqual([
      'i',
      '−i',
    ]);
    const imaginary = table(run({ operation: 'eigen', a: '0 -2\n1 0' }));
    expect(imaginary.map((r) => [r[0], r[2]])).toEqual([
      ['1.41421356237309i', s.rounded],
      ['-1.41421356237309i', s.rounded],
    ]);
  });

  it('writes the characteristic polynomial', () => {
    const readout = run({ operation: 'eigen', a: '1 2\n3 4' });
    const rows = readout.sections.find((x) => x.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows[0]?.value).toBe('λ² − 5λ − 2');
  });
});

describe('formatting helpers', () => {
  it('formats polynomials', () => {
    const c = (...n: number[]) => n.map((x) => rational(BigInt(x)));
    expect(formatPolynomial(c(-6, 11, -6, 1))).toBe('λ³ − 6λ² + 11λ − 6');
    expect(formatPolynomial(c(0, 0, 1))).toBe('λ²');
    expect(formatPolynomial(c(0))).toBe('0');
    expect(formatPolynomial([rational(1n, 2n), rational(-1n)])).toBe('−λ + 1/2');
  });

  it('formats eigenvalues', () => {
    expect(
      formatEigenvalue({ re: 0.5, im: 0, multiplicity: 1, exactRe: rational(1n, 2n) }, 'decimal'),
    ).toBe('0.5');
    expect(formatEigenvalue({ re: 1.5, im: -0.5, multiplicity: 1 }, 'fraction')).toBe('1.5 - 0.5i');
  });
});
