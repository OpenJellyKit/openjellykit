/**
 * Rational-matrix engine: exact linear algebra on fractions.
 *
 * Matrices are rows of exact rationals (from @/engines/rational), so
 * elimination never loses a digit: a singular matrix has determinant exactly
 * 0, never 1e-17, and an inverse comes out as fractions. Eigenvalues are the
 * one numerical step: the characteristic polynomial is exact, its repeated
 * factors are split off exactly, the real roots are counted exactly, and the
 * roots themselves are found in floating point and made exact when they are
 * rational. Used by the matrix calculator and the linear equation solver.
 * See README.md.
 */
import { gcd, lcm } from '@/engines/integer-math';
import {
  add,
  divide,
  formatFraction,
  multiply,
  parseRational,
  rational,
  subtract,
  toDecimalString,
  type Rational,
} from '@/engines/rational';
import { isToolError, ToolError } from '@/lib/errors';
import { degree, squareFree, trim, type Poly } from './polynomial';
import { rootsOf, toDouble } from './roots';
import { s } from './strings';

export { toDouble };

/** Rows of exact entries. Every row has the same length. */
export type Matrix = Rational[][];

/** Largest number of rows or columns parseMatrix accepts by default. */
export const MAX_DIMENSION = 10;
/** Most digits in the numerator or denominator of an entry. */
export const MAX_ENTRY_DIGITS = 15;

const ZERO = rational(0n);
const ONE = rational(1n);

export function negate(r: Rational): Rational {
  return rational(-r.num, r.den);
}

export function isZero(r: Rational): boolean {
  return r.num === 0n;
}

function parseEntry(text: string, row: number, column: number): Rational {
  let value: Rational;
  try {
    value = parseRational(text, 64);
  } catch (error) {
    if (!isToolError(error)) throw error;
    throw new ToolError(
      s.badEntry(row, column, text.length > 24 ? `${text.slice(0, 24)}…` : text),
      {
        detail: s.entryForms,
      },
    );
  }
  const digits = (n: bigint) => (n < 0n ? -n : n).toString().length;
  if (digits(value.num) > MAX_ENTRY_DIGITS || digits(value.den) > MAX_ENTRY_DIGITS) {
    throw new ToolError(s.entryTooLarge(row, column, MAX_ENTRY_DIGITS));
  }
  return value;
}

/**
 * Reads a matrix written one row per line (or rows separated by semicolons),
 * with entries separated by spaces, tabs or commas. Brackets and bars are
 * ignored, so "[[1, 2], [3, 4]]" and "| 1 2 |" both work. Entries are whole
 * numbers, decimals (with an optional exponent) or fractions such as 3/4.
 */
export function parseMatrix(text: string, maxDimension = MAX_DIMENSION): Matrix {
  const lines = text
    .replace(/\]\s*[,;]?\s*\[/g, '\n')
    .replace(/[[\](){}|│]/g, ' ')
    .split(/[\n;]+/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length === 0) throw new ToolError(s.empty);
  if (lines.length > maxDimension) throw new ToolError(s.tooManyRows(maxDimension));
  const rows = lines.map((line, i) => {
    const cells = line.split(/[\s,]+/).filter((cell) => cell !== '');
    if (cells.length > maxDimension) throw new ToolError(s.tooManyColumns(maxDimension));
    return cells.map((cell, j) => parseEntry(cell, i + 1, j + 1));
  });
  const width = rows[0]?.length ?? 0;
  rows.forEach((row, i) => {
    if (row.length !== width) throw new ToolError(s.ragged(i + 1, row.length, width));
  });
  return rows;
}

export function size(m: Matrix): { rows: number; columns: number } {
  return { rows: m.length, columns: m[0]?.length ?? 0 };
}

function at(m: Matrix, i: number, j: number): Rational {
  return m[i]?.[j] ?? ZERO;
}

function requireSquare(m: Matrix): number {
  const { rows, columns } = size(m);
  if (rows !== columns) throw new ToolError(s.notSquare(rows, columns));
  return rows;
}

function requireSameSize(a: Matrix, b: Matrix): void {
  const x = size(a);
  const y = size(b);
  if (x.rows !== y.rows || x.columns !== y.columns) {
    throw new ToolError(s.sizeMismatch(x.rows, x.columns, y.rows, y.columns));
  }
}

export function identity(n: number): Matrix {
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO)),
  );
}

export function addMatrices(a: Matrix, b: Matrix): Matrix {
  requireSameSize(a, b);
  return a.map((row, i) => row.map((x, j) => add(x, at(b, i, j))));
}

export function subtractMatrices(a: Matrix, b: Matrix): Matrix {
  requireSameSize(a, b);
  return a.map((row, i) => row.map((x, j) => subtract(x, at(b, i, j))));
}

export function scaleMatrix(m: Matrix, k: Rational): Matrix {
  return m.map((row) => row.map((x) => multiply(x, k)));
}

export function multiplyMatrices(a: Matrix, b: Matrix): Matrix {
  const x = size(a);
  const y = size(b);
  if (x.columns !== y.rows) throw new ToolError(s.productMismatch(x.columns, y.rows));
  return a.map((row) =>
    Array.from({ length: y.columns }, (_, j) =>
      row.reduce((sum, value, k) => add(sum, multiply(value, at(b, k, j))), ZERO),
    ),
  );
}

export function transpose(m: Matrix): Matrix {
  const { rows, columns } = size(m);
  return Array.from({ length: columns }, (_, j) =>
    Array.from({ length: rows }, (_, i) => at(m, i, j)),
  );
}

export function trace(m: Matrix): Rational {
  const n = requireSquare(m);
  let sum = ZERO;
  for (let i = 0; i < n; i++) sum = add(sum, at(m, i, i));
  return sum;
}

/** One elementary row operation, with the matrix as it stands afterwards. Rows count from 0. */
export type RowOperation =
  | { kind: 'swap'; a: number; b: number }
  | { kind: 'scale'; row: number; factor: Rational }
  /** row `target` += factor × row `source` */
  | { kind: 'addMultiple'; target: number; source: number; factor: Rational };

export type RowStep = RowOperation & { matrix: Matrix };

export type Reduction = {
  /** The reduced row echelon form. */
  matrix: Matrix;
  /** For each pivot, its column, in row order. */
  pivots: number[];
  /** Every operation, in order; empty unless `record` was set. */
  steps: RowStep[];
};

function copy(m: Matrix): Matrix {
  return m.map((row) => row.slice());
}

/**
 * Gauss–Jordan elimination to reduced row echelon form. Only the first
 * `columns` columns are used as pivots, so an augmented matrix [A | b] is
 * reduced with `columns` set to A's width. A pivot of 1 or -1 is preferred
 * when the column offers one, which keeps hand-checkable steps free of
 * fractions for longer.
 */
export function rref(
  input: Matrix,
  options: { columns?: number; record?: boolean } = {},
): Reduction {
  const m = copy(input);
  const { rows, columns: width } = size(m);
  const columns = Math.min(options.columns ?? width, width);
  const steps: RowStep[] = [];
  const pivots: number[] = [];
  const log = (step: RowOperation) => {
    if (options.record) steps.push({ ...step, matrix: copy(m) });
  };
  let r = 0;
  for (let c = 0; c < columns && r < rows; c++) {
    let pick = -1;
    for (let i = r; i < rows; i++) {
      const value = at(m, i, c);
      if (isZero(value)) continue;
      if (pick === -1) pick = i;
      if (value.den === 1n && (value.num === 1n || value.num === -1n)) {
        pick = i;
        break;
      }
    }
    if (pick === -1) continue;
    if (pick !== r) {
      [m[r], m[pick]] = [m[pick] as Rational[], m[r] as Rational[]];
      log({ kind: 'swap', a: r, b: pick });
    }
    const pivot = at(m, r, c);
    if (!(pivot.num === 1n && pivot.den === 1n)) {
      const factor = divide(ONE, pivot);
      m[r] = (m[r] as Rational[]).map((x) => multiply(x, factor));
      log({ kind: 'scale', row: r, factor });
    }
    for (let i = 0; i < rows; i++) {
      const value = at(m, i, c);
      if (i === r || isZero(value)) continue;
      const factor = negate(value);
      const source = m[r] as Rational[];
      m[i] = (m[i] as Rational[]).map((x, j) => add(x, multiply(factor, source[j] ?? ZERO)));
      log({ kind: 'addMultiple', target: i, source: r, factor });
    }
    pivots.push(c);
    r++;
  }
  return { matrix: m, pivots, steps };
}

export function rank(m: Matrix): number {
  return rref(m).pivots.length;
}

/**
 * The matrix times the least common multiple of its denominators, as whole
 * numbers. Working on these avoids a gcd after every operation, which is what
 * makes fractions with many different denominators slow.
 */
function wholeNumbers(m: Matrix): { b: bigint[][]; scale: bigint } {
  const scale = m.reduce((l, row) => row.reduce((acc, x) => lcm(acc, x.den), l), 1n) || 1n;
  return { b: m.map((row) => row.map((x) => (x.num * scale) / x.den)), scale };
}

/** The determinant, by fraction-free (Bareiss) elimination: exact, so a singular matrix gives exactly 0. */
export function determinant(input: Matrix): Rational {
  const n = requireSquare(input);
  const { b, scale } = wholeNumbers(input);
  const get = (i: number, j: number) => b[i]?.[j] ?? 0n;
  let sign = 1n;
  let previous = 1n;
  for (let k = 0; k < n - 1; k++) {
    if (get(k, k) === 0n) {
      let pick = -1;
      for (let i = k + 1; i < n; i++) {
        if (get(i, k) !== 0n) {
          pick = i;
          break;
        }
      }
      if (pick === -1) return ZERO;
      [b[k], b[pick]] = [b[pick] as bigint[], b[k] as bigint[]];
      sign = -sign;
    }
    const pivot = get(k, k);
    for (let i = k + 1; i < n; i++) {
      const row = b[i] as bigint[];
      const lead = get(i, k);
      for (let j = k + 1; j < n; j++) row[j] = (get(i, j) * pivot - lead * get(k, j)) / previous;
      row[k] = 0n;
    }
    previous = pivot;
  }
  return rational(sign * get(n - 1, n - 1), scale ** BigInt(n));
}

/** The inverse, by Gauss–Jordan on [A | I]. Throws a ToolError when A is singular. */
export function inverse(m: Matrix): Matrix {
  const n = requireSquare(m);
  const id = identity(n);
  const augmented = m.map((row, i) => [...row, ...(id[i] as Rational[])]);
  const reduced = rref(augmented, { columns: n });
  if (reduced.pivots.length < n) throw new ToolError(s.singular);
  return reduced.matrix.map((row) => row.slice(n));
}

/**
 * Whole-number power k ≥ 0 of a square matrix, by repeated squaring. Works on
 * A = B/s with B whole, so the products need no gcd until the end: with
 * fractional entries that reduction at every step took seconds.
 */
export function power(m: Matrix, k: number): Matrix {
  const n = requireSquare(m);
  const { b, scale } = wholeNumbers(m);
  const times = (x: bigint[][], y: bigint[][]) =>
    x.map((row) =>
      Array.from({ length: n }, (_, j) =>
        row.reduce((sum, value, i) => sum + value * (y[i]?.[j] ?? 0n), 0n),
      ),
    );
  let result: bigint[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1n : 0n)),
  );
  let base = b;
  for (let e = k; e > 0; e = Math.floor(e / 2)) {
    if (e % 2 === 1) result = times(result, base);
    if (e > 1) base = times(base, base);
  }
  const divisor = scale ** BigInt(k);
  return result.map((row) => row.map((x) => reduceOver(x, scale, divisor)));
}

/**
 * x / d in lowest terms, where every prime factor of d divides s. A plain gcd
 * of two numbers thousands of digits long takes a tenth of a second; taking
 * out common factors of the short s instead costs a few remainders.
 */
function reduceOver(x: bigint, s: bigint, d: bigint): Rational {
  let num = x;
  let den = d;
  for (;;) {
    const common = gcd(s, num % s);
    const shared = gcd(common, den % common);
    if (shared === 1n) break;
    num /= shared;
    den /= shared;
  }
  return { num, den };
}

/**
 * A basis of the null space {x : Ax = 0}, one vector per free column, each
 * scaled to whole numbers with no common factor. Empty when only x = 0 solves it.
 */
export function nullSpace(m: Matrix): Rational[][] {
  const { columns } = size(m);
  const { matrix, pivots } = rref(m);
  const free = Array.from({ length: columns }, (_, j) => j).filter((j) => !pivots.includes(j));
  return free.map((f) => {
    const v = Array.from({ length: columns }, (_, j) => (j === f ? ONE : ZERO));
    pivots.forEach((p, row) => {
      v[p] = negate(at(matrix, row, f));
    });
    return integerVector(v);
  });
}

/** The same direction with whole-number entries and no common factor; first non-zero entry positive. */
export function integerVector(v: Rational[]): Rational[] {
  const denominators = v.reduce((l, x) => lcm(l, x.den), 1n) || 1n;
  const whole = v.map((x) => (x.num * denominators) / x.den);
  const divisor = whole.reduce((g, x) => gcd(g, x), 0n) || 1n;
  const first = whole.find((x) => x !== 0n) ?? 1n;
  const sign = first < 0n ? -1n : 1n;
  return whole.map((x) => rational((sign * x) / divisor));
}

/**
 * The characteristic polynomial det(λI − A), monic, as exact coefficients
 * from the constant term up, by the Faddeev–LeVerrier recurrence.
 */
export function characteristicPolynomial(m: Matrix): Rational[] {
  const n = requireSquare(m);
  // On whole numbers B = sA, every division by k below is exact.
  const { b, scale } = wholeNumbers(m);
  const times = (x: bigint[][], y: bigint[][]) =>
    x.map((row) =>
      Array.from({ length: n }, (_, j) =>
        row.reduce((sum, value, k) => sum + value * (y[k]?.[j] ?? 0n), 0n),
      ),
    );
  const c: bigint[] = Array.from({ length: n + 1 }, () => 0n);
  c[n] = 1n;
  let current: bigint[][] = b.map((row) => row.map(() => 0n));
  for (let k = 1; k <= n; k++) {
    const add = c[n - k + 1] ?? 0n;
    current = times(b, current).map((row, i) => row.map((x, j) => (i === j ? x + add : x)));
    const product = times(b, current);
    let tr = 0n;
    for (let i = 0; i < n; i++) tr += product[i]?.[i] ?? 0n;
    c[n - k] = -tr / BigInt(k);
  }
  // det(λI − A) = s⁻ⁿ·det(sλI − B): coefficient i of A's polynomial is cᵢ / s^(n−i).
  return c.map((x, i) => rational(x, scale ** BigInt(n - i)));
}

/**
 * Beyond this many digits in a coefficient of the characteristic polynomial
 * (entries with many unrelated denominators), repeated eigenvalues are not
 * split off exactly; each root is then reported once per occurrence.
 */
const EXACT_DIGIT_BUDGET = 150;

export type Eigenvalue = {
  re: number;
  im: number;
  /** How many times it is a root of the characteristic polynomial. */
  multiplicity: number;
  /** Set when the real part is known exactly. */
  exactRe?: Rational;
  /** Set, with exactRe, when a complex eigenvalue is known exactly. */
  exactIm?: Rational;
  /**
   * Set when the polynomial was too long to factor exactly: a repeated
   * eigenvalue then appears once per occurrence, each with multiplicity 1.
   */
  ungrouped?: true;
};

/**
 * Every eigenvalue with its algebraic multiplicity: real ones in ascending
 * order, then complex conjugate pairs. Rational eigenvalues are exact; others
 * are correct to about 15 significant digits, because repeated roots are split
 * off exactly before any rounding happens.
 */
export function eigenvalues(m: Matrix): Eigenvalue[] {
  requireSquare(m);
  const p: Poly = trim(characteristicPolynomial(m));
  const out: Eigenvalue[] = [];
  const length = (n: bigint) => (n < 0n ? -n : n).toString().length;
  const largest = Math.max(...p.map((c) => length(c.num) + length(c.den)));
  if (largest > EXACT_DIGIT_BUDGET) {
    // Exact factoring would stall on coefficients this long; the roots alone stay quick.
    for (const root of rootsOf(p, false)) out.push({ ...root, multiplicity: 1, ungrouped: true });
  } else {
    for (const { factor, multiplicity } of squareFree(p)) {
      if (degree(factor) < 1) continue;
      for (const root of rootsOf(factor)) out.push({ ...root, multiplicity });
    }
  }
  return out.sort((a, b) => {
    const aReal = a.im === 0 ? 0 : 1;
    const bReal = b.im === 0 ? 0 : 1;
    return aReal - bReal || a.re - b.re || b.im - a.im;
  });
}

export type NumberStyle = 'fraction' | 'decimal';

/** One entry as a fraction ("-3/4") or a decimal rounded to `places` ("-0.75"). */
export function formatEntry(r: Rational, style: NumberStyle, places = 6): string {
  return style === 'fraction' ? formatFraction(r) : toDecimalString(r, places);
}

/**
 * A matrix as aligned text, one row per line in brackets. With `bar` set, a
 * vertical bar is drawn before that column, as in an augmented matrix [A | b].
 */
export function formatMatrix(
  m: Matrix,
  style: NumberStyle = 'fraction',
  options: { places?: number; bar?: number } = {},
): string {
  const cells = m.map((row) => row.map((x) => formatEntry(x, style, options.places)));
  const widths = (cells[0] ?? []).map((_, j) =>
    Math.max(...cells.map((row) => (row[j] ?? '').length)),
  );
  return cells
    .map((row) => {
      const parts = row.map((cell, j) => cell.padStart(widths[j] ?? 0));
      if (options.bar !== undefined && options.bar > 0 && options.bar < parts.length) {
        return `[ ${parts.slice(0, options.bar).join('  ')} | ${parts.slice(options.bar).join('  ')} ]`;
      }
      return `[ ${parts.join('  ')} ]`;
    })
    .join('\n');
}
