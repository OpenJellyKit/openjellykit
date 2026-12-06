import { describe, expect, it } from 'vitest';
import { formatFraction, rational, type Rational } from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import {
  addMatrices,
  characteristicPolynomial,
  determinant,
  eigenvalues,
  formatMatrix,
  identity,
  integerVector,
  inverse,
  multiplyMatrices,
  nullSpace,
  parseMatrix,
  power,
  rank,
  rref,
  scaleMatrix,
  subtractMatrices,
  trace,
  transpose,
  type Matrix,
} from './index';
import { countNegativeRoots, countRealRoots, squareFree } from './polynomial';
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

const m = (text: string) => parseMatrix(text);
const show = (x: Matrix) => x.map((row) => row.map(formatFraction).join(' ')).join('; ');
const r = (n: number, d = 1) => rational(BigInt(n), BigInt(d));
const poly = (...c: number[]) => c.map((x) => r(x));

describe('parseMatrix', () => {
  it('reads rows by line, semicolon, brackets and JSON-like nesting', () => {
    expect(show(m('1 2\n3 4'))).toBe('1 2; 3 4');
    expect(show(m('1, 2; 3, 4'))).toBe('1 2; 3 4');
    expect(show(m('[[1, 2], [3, 4]]'))).toBe('1 2; 3 4');
    expect(show(m('| 1  2 |\n| 3  4 |'))).toBe('1 2; 3 4');
    expect(show(m('  1\t-2/4 \n\n 0.25  1e2 \n'))).toBe('1 -1/2; 1/4 100');
    expect(show(m('−3 1'))).toBe('-3 1');
  });

  it('refuses what it cannot read, saying where', () => {
    expect(errorOf(() => m('')).message).toBe(s.empty);
    expect(errorOf(() => m(' \n ; ')).message).toBe(s.empty);
    expect(errorOf(() => m('1 2\n3')).message).toBe(s.ragged(2, 1, 2));
    const bad = errorOf(() => m('1 2\n3 x'));
    expect(bad.message).toBe(s.badEntry(2, 2, 'x'));
    expect(bad.detail).toBe(s.entryForms);
    expect(errorOf(() => m('1/0')).message).toBe(s.badEntry(1, 1, '1/0'));
    expect(errorOf(() => m('😀')).message).toBe(s.badEntry(1, 1, '😀'));
    expect(errorOf(() => m('1234567890123456')).message).toBe(s.entryTooLarge(1, 1, 15));
    expect(errorOf(() => m('1e400')).message).toBe(s.entryTooLarge(1, 1, 15));
    expect(errorOf(() => m(Array(11).fill('1').join('\n'))).message).toBe(s.tooManyRows(10));
    expect(errorOf(() => m(Array(11).fill('1').join(' '))).message).toBe(s.tooManyColumns(10));
  });

  it('does not choke on a huge paste', () => {
    expect(errorOf(() => m('1 '.repeat(200_000))).message).toBe(s.tooManyColumns(10));
  });
});

describe('arithmetic', () => {
  const a = m('1 2\n3 4');
  const b = m('5 6\n7 8');

  it('adds, subtracts, scales and multiplies exactly', () => {
    expect(show(addMatrices(a, b))).toBe('6 8; 10 12');
    expect(show(subtractMatrices(a, b))).toBe('-4 -4; -4 -4');
    expect(show(scaleMatrix(a, r(1, 2)))).toBe('1/2 1; 3/2 2');
    expect(show(multiplyMatrices(a, b))).toBe('19 22; 43 50');
    expect(show(multiplyMatrices(b, a))).toBe('23 34; 31 46');
    expect(show(multiplyMatrices(m('1 2 3'), m('4\n5\n6')))).toBe('32');
    expect(show(multiplyMatrices(m('0.1 0.2'), m('1\n1')))).toBe('3/10');
  });

  it('transposes, traces and raises to powers', () => {
    expect(show(transpose(m('1 2 3\n4 5 6')))).toBe('1 4; 2 5; 3 6');
    expect(formatFraction(trace(a))).toBe('5');
    expect(show(power(m('1 1\n1 0'), 10))).toBe('89 55; 55 34');
    expect(show(power(a, 0))).toBe('1 0; 0 1');
    const f = m('1/2 1/3\n-1/5 7/4');
    expect(show(power(f, 3))).toBe(show(multiplyMatrices(f, multiplyMatrices(f, f))));
    const squared = power(m('0 1/2\n-1/3 0'), 2);
    expect(show(squared)).toBe('-1/6 0; 0 -1/6');
    expect(squared[0]?.[1]).toEqual(r(0));
  });

  it(
    'raises a 10 × 10 matrix of unrelated 15-digit fractions to the 20th power quickly',
    { timeout: 60_000 },
    () => {
      const text = Array.from({ length: 10 }, (_, i) =>
        Array.from(
          { length: 10 },
          (_, j) => `${999999999999999 - i * j}/${999999999999989 - i - j}`,
        ).join(' '),
      ).join('\n');
      const start = performance.now();
      const result = power(m(text), 20);
      expect(performance.now() - start).toBeLessThan(10000);
      expect(result).toHaveLength(10);
    },
  );

  it('refuses mismatched sizes', () => {
    expect(errorOf(() => addMatrices(a, m('1 2 3'))).message).toBe(s.sizeMismatch(2, 2, 1, 3));
    expect(errorOf(() => multiplyMatrices(m('1 2 3'), a)).message).toBe(s.productMismatch(3, 2));
    expect(errorOf(() => trace(m('1 2'))).message).toBe(s.notSquare(1, 2));
  });
});

describe('determinant, rank and inverse', () => {
  it('matches known determinants', () => {
    expect(formatFraction(determinant(m('1 2\n3 4')))).toBe('-2');
    expect(formatFraction(determinant(m('6 1 1\n4 -2 5\n2 8 7')))).toBe('-306');
    expect(formatFraction(determinant(m('0 1\n1 0')))).toBe('-1');
    expect(formatFraction(determinant(m('1 1/2 1/3\n1/2 1/3 1/4\n1/3 1/4 1/5')))).toBe('1/2160');
    expect(formatFraction(determinant(m('7')))).toBe('7');
    expect(formatFraction(determinant(identity(10)))).toBe('1');
  });

  it('gives exactly zero for singular matrices that fool floating point', () => {
    expect(formatFraction(determinant(m('1 2 3\n4 5 6\n7 8 9')))).toBe('0');
    expect(formatFraction(determinant(m('0.1 0.2\n0.3 0.6')))).toBe('0');
  });

  it('finds the rank', () => {
    expect(rank(m('1 2 3\n4 5 6\n7 8 9'))).toBe(2);
    expect(rank(m('0 0\n0 0'))).toBe(0);
    expect(rank(m('1 2\n2 4\n3 6'))).toBe(1);
    expect(rank(identity(5))).toBe(5);
  });

  it('inverts exactly, and the product is the identity', () => {
    const hilbert = m('1 1/2 1/3\n1/2 1/3 1/4\n1/3 1/4 1/5');
    expect(show(inverse(hilbert))).toBe('9 -36 30; -36 192 -180; 30 -180 180');
    expect(show(inverse(m('4 7\n2 6')))).toBe('3/5 -7/10; -1/5 2/5');
    const a = m('2 -1 0\n-1 2 -1\n0 -1 2');
    expect(show(multiplyMatrices(a, inverse(a)))).toBe(show(identity(3)));
    expect(errorOf(() => inverse(m('1 2\n2 4'))).message).toBe(s.singular);
  });

  it('records Gauss–Jordan steps that end in the reduced form', () => {
    const { matrix, pivots, steps } = rref(m('0 2 4\n1 1 1'), { record: true });
    expect(show(matrix)).toBe('1 0 -1; 0 1 2');
    expect(pivots).toEqual([0, 1]);
    expect(steps[0]).toMatchObject({ kind: 'swap', a: 0, b: 1 });
    expect(show(steps[steps.length - 1]?.matrix ?? [])).toBe(show(matrix));
    expect(rref(m('1 2\n3 4')).steps).toEqual([]);
  });

  it('finds a whole-number null space basis', () => {
    expect(nullSpace(m('1 2 3\n4 5 6\n7 8 9')).map((v) => v.map(formatFraction))).toEqual([
      ['1', '-2', '1'],
    ]);
    expect(nullSpace(identity(3))).toEqual([]);
    expect(integerVector([r(-1, 2), r(1, 3)]).map(formatFraction)).toEqual(['3', '-2']);
  });
});

describe('characteristic polynomial and eigenvalues', () => {
  it('builds the characteristic polynomial exactly', () => {
    expect(characteristicPolynomial(m('1 2\n3 4')).map(formatFraction)).toEqual(['-2', '-5', '1']);
    // (λ−1)(λ−2)(λ−3) = λ³ − 6λ² + 11λ − 6
    expect(characteristicPolynomial(m('1 0 0\n0 2 0\n0 0 3')).map(formatFraction)).toEqual([
      '-6',
      '11',
      '-6',
      '1',
    ]);
  });

  it('splits repeated factors and counts real roots exactly', () => {
    // (x − 1)²(x + 2) = x³ − 3x + 2
    const parts = squareFree(poly(2, -3, 0, 1));
    expect(parts.map((p) => [p.factor.map(formatFraction), p.multiplicity])).toEqual([
      [['2', '1'], 1],
      [['-1', '1'], 2],
    ]);
    expect(countRealRoots(poly(-2, 0, 1))).toBe(2);
    expect(countRealRoots(poly(1, 0, 1))).toBe(0);
    expect(countRealRoots(poly(0, -1, 0, 1))).toBe(3);
    // (x + 2)(x + 3)(x − 1)x: two negative roots; 0 and 1 are not counted.
    expect(countNegativeRoots(poly(0, -6, 1, 4, 1))).toBe(2);
    expect(countNegativeRoots(poly(1, 0, 1))).toBe(0);
    expect(countNegativeRoots(poly(5))).toBe(0);
  });

  const values = (text: string) =>
    eigenvalues(m(text)).map((e) => ({
      re: e.re,
      im: e.im,
      k: e.multiplicity,
      exact: e.exactRe && formatFraction(e.exactRe as Rational),
    }));

  it('finds rational eigenvalues exactly, with multiplicity', () => {
    expect(values('2 0\n0 3')).toEqual([
      { re: 2, im: 0, k: 1, exact: '2' },
      { re: 3, im: 0, k: 1, exact: '3' },
    ]);
    expect(values('2 1\n1 2').map((e) => e.exact)).toEqual(['1', '3']);
    expect(values('1 1\n0 1')).toEqual([{ re: 1, im: 0, k: 2, exact: '1' }]);
    expect(values('1 0 0 0\n0 1 0 0\n0 0 1 0\n0 0 0 1')).toEqual([
      { re: 1, im: 0, k: 4, exact: '1' },
    ]);
    expect(values('0 0\n0 0')).toEqual([{ re: 0, im: 0, k: 2, exact: '0' }]);
    expect(values('1/2 0\n0 -1/3').map((e) => e.exact)).toEqual(['-1/3', '1/2']);
  });

  it('finds irrational and complex eigenvalues', () => {
    const [a, b] = values('1 2\n3 4');
    expect(a?.re).toBeCloseTo((5 - Math.sqrt(33)) / 2, 14);
    expect(b?.re).toBeCloseTo((5 + Math.sqrt(33)) / 2, 14);
    expect(a?.exact).toBeUndefined();
    const rotation = eigenvalues(m('0 -1\n1 0'));
    expect(rotation.map((e) => [e.re, e.im])).toEqual([
      [0, 1],
      [0, -1],
    ]);
    expect(rotation[0]?.exactIm && formatFraction(rotation[0].exactIm)).toBe('1');
    const mixed = eigenvalues(m('1 -2 0\n2 1 0\n0 0 3'));
    expect(mixed.map((e) => [e.re, e.im])).toEqual([
      [3, 0],
      [1, 2],
      [1, -2],
    ]);
  });

  it('keeps complex pairs whose real parts are equal apart', () => {
    const pairs = eigenvalues(m('1 -1 0 0\n1 1 0 0\n0 0 1 -2\n0 0 2 1'));
    expect(pairs.map((e) => [e.re, e.im])).toEqual([
      [1, 2],
      [1, 1],
      [1, -1],
      [1, -2],
    ]);
    const imaginary = eigenvalues(m('0 -2 0 0\n1 0 0 0\n0 0 0 -3\n0 0 1 0'));
    expect(imaginary.map((e) => e.im).sort((a, b) => a - b)).toEqual(
      [-Math.sqrt(3), -Math.sqrt(2), Math.sqrt(2), Math.sqrt(3)].map((x) => expect.closeTo(x, 14)),
    );
  });

  it('gives pure imaginary eigenvalues a real part of exactly 0', () => {
    for (const text of ['0 -2\n1 0', '0 1 2 3\n-1 0 4 5\n-2 -4 0 6\n-3 -5 -6 0']) {
      for (const e of eigenvalues(m(text))) {
        expect(e.re).toBe(0);
        expect(e.exactRe && formatFraction(e.exactRe)).toBe('0');
        expect(e.exactIm).toBeUndefined();
      }
    }
    // Real parts that are merely small stay as they are.
    const near = eigenvalues(m('1/1000 -2\n1 1/1000'));
    expect(near[0]?.re).toBeCloseTo(0.001, 15);
  });

  it('stays accurate on a 10 × 10 matrix with known eigenvalues', () => {
    // Tridiagonal 2, −1: eigenvalues 2 − 2cos(kπ/11).
    const text = Array.from({ length: 10 }, (_, i) =>
      Array.from({ length: 10 }, (_, j) => (i === j ? 2 : Math.abs(i - j) === 1 ? -1 : 0)).join(
        ' ',
      ),
    ).join('\n');
    const found = eigenvalues(m(text)).map((e) => e.re);
    const expected = Array.from(
      { length: 10 },
      (_, k) => 2 - 2 * Math.cos(((k + 1) * Math.PI) / 11),
    );
    found.forEach((x, i) => expect(x).toBeCloseTo(expected[i] ?? NaN, 14));
  });

  it('handles a dense 10 × 10 matrix of 15-digit fractions in reasonable time', () => {
    const text = Array.from({ length: 10 }, (_, i) =>
      Array.from(
        { length: 10 },
        (_, j) =>
          `${(123456789012345 * (i + 1) + 98765 * j) % 999999999999989}/${999999999999 - i * 7 - j}`,
      ).join(' '),
    ).join('\n');
    const start = performance.now();
    const a = m(text);
    determinant(a);
    inverse(a);
    const found = eigenvalues(a);
    expect(found.reduce((n, e) => n + e.multiplicity, 0)).toBe(10);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

describe('formatMatrix', () => {
  it('aligns columns and draws an augmented bar', () => {
    expect(formatMatrix(m('1 -2\n10 3/4'))).toBe('[  1   -2 ]\n[ 10  3/4 ]');
    expect(formatMatrix(m('1 2 3\n4 5 6'), 'fraction', { bar: 2 })).toBe(
      '[ 1  2 | 3 ]\n[ 4  5 | 6 ]',
    );
    expect(formatMatrix(m('1/3 2'), 'decimal', { places: 4 })).toBe('[ 0.3333  2 ]');
  });
});
