/**
 * Roots of a square-free polynomial with rational coefficients: found in
 * floating point by the Aberth–Ehrlich method, told apart as real or complex
 * by an exact count of the real roots, and made exact where a root turns out
 * to be rational (checked by substituting it back). Private to the engine.
 */
import { abs, lcm } from '@/engines/integer-math';
import { fromNumber, rational, type Rational } from '@/engines/rational';
import {
  countNegativeRoots,
  countRealRoots,
  degree,
  gcdPoly,
  monic,
  type Poly,
} from './polynomial';

export type Root = { re: number; im: number; exactRe?: Rational; exactIm?: Rational };

type C = { re: number; im: number };

function bitLength(n: bigint): number {
  return n === 0n ? 0 : abs(n).toString(2).length;
}

/** A rational as the nearest double, without overflow when its parts are huge. */
export function toDouble(r: Rational): number {
  const excess = Math.max(bitLength(r.num), bitLength(r.den)) - 1000;
  if (excess <= 0) return Number(r.num) / Number(r.den);
  const shift = BigInt(excess);
  return Number(r.num >> shift) / Number(r.den >> shift);
}

function times2(r: Rational, power: number): Rational {
  return power >= 0
    ? rational(r.num << BigInt(power), r.den)
    : rational(r.num, r.den << BigInt(-power));
}

function cmul(a: C, b: C): C {
  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}

function cdiv(a: C, b: C): C {
  const d = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
}

function horner(coefficients: number[], z: C): { value: C; slope: C } {
  let value: C = { re: 0, im: 0 };
  let slope: C = { re: 0, im: 0 };
  for (let i = coefficients.length - 1; i >= 0; i--) {
    slope = { re: cmul(slope, z).re + value.re, im: cmul(slope, z).im + value.im };
    const next = cmul(value, z);
    value = { re: next.re + (coefficients[i] ?? 0), im: next.im };
  }
  return { value, slope };
}

/** Aberth–Ehrlich iteration on a monic polynomial whose roots lie in |z| ≤ 2. */
function aberth(coefficients: number[]): C[] {
  const n = coefficients.length - 1;
  const z: C[] = Array.from({ length: n }, (_, k) => {
    const angle = (2 * Math.PI * k) / n + 0.4;
    return { re: Math.cos(angle), im: Math.sin(angle) };
  });
  for (let iteration = 0; iteration < 800; iteration++) {
    let largest = 0;
    for (let k = 0; k < n; k++) {
      const zk = z[k] as C;
      const { value, slope } = horner(coefficients, zk);
      if (value.re === 0 && value.im === 0) continue;
      const ratio = cdiv(value, slope);
      let sum: C = { re: 0, im: 0 };
      for (let j = 0; j < n; j++) {
        if (j === k) continue;
        const zj = z[j] as C;
        const inv = cdiv({ re: 1, im: 0 }, { re: zk.re - zj.re, im: zk.im - zj.im });
        sum = { re: sum.re + inv.re, im: sum.im + inv.im };
      }
      const rs = cmul(ratio, sum);
      const step = cdiv(ratio, { re: 1 - rs.re, im: -rs.im });
      if (!Number.isFinite(step.re) || !Number.isFinite(step.im)) continue;
      z[k] = { re: zk.re - step.re, im: zk.im - step.im };
      largest = Math.max(largest, Math.hypot(step.re, step.im) / (1 + Math.hypot(zk.re, zk.im)));
    }
    if (largest < 1e-16) break;
  }
  return z;
}

/** Continued-fraction approximations of x, simplest first. */
function convergents(x: number, limit = 40): Rational[] {
  const out: Rational[] = [];
  let [h0, h1, k0, k1] = [0n, 1n, 1n, 0n];
  let value = x;
  for (let i = 0; i < limit && Number.isFinite(value); i++) {
    const a = Math.floor(value);
    const big = BigInt(a);
    [h0, h1] = [h1, big * h1 + h0];
    [k0, k1] = [k1, big * k1 + k0];
    out.push(rational(h1, k1));
    const fraction = value - a;
    if (fraction < 1e-18 || k1 > 10n ** 15n) break;
    value = 1 / fraction;
  }
  return out;
}

/** Convergents close enough to x that they could be the exact value it rounds. */
function candidates(x: number, limit = 40): Rational[] {
  const tolerance = 1e-8 * (1 + Math.abs(x));
  return convergents(x, limit).filter((r) => Math.abs(toDouble(r) - x) <= tolerance);
}

/** The polynomial times the lcm of its denominators: whole-number coefficients, same roots. */
function wholeCoefficients(p: Poly): bigint[] {
  const scale = p.reduce((l, c) => lcm(l, c.den), 1n) || 1n;
  return p.map((c) => (c.num * scale) / c.den);
}

/**
 * bⁿ·P(a/b) for whole-number coefficients, and bⁿ⁻¹·P′(a/b): exact values with
 * no fractions to reduce, which keeps checks quick on very long coefficients.
 */
function homogeneous(c: bigint[], a: bigint, b: bigint): { value: bigint; slope: bigint } {
  const n = c.length - 1;
  let value = 0n;
  let slope = 0n;
  let aPower = 1n;
  let lower = 1n;
  const bPowers = [1n];
  for (let i = 1; i <= n; i++) bPowers.push((bPowers[i - 1] as bigint) * b);
  for (let i = 0; i <= n; i++) {
    const ci = c[i] as bigint;
    value += ci * aPower * (bPowers[n - i] as bigint);
    if (i >= 1) {
      slope += BigInt(i) * ci * lower * (bPowers[n - i] as bigint);
      lower = aPower;
    }
    aPower *= a;
  }
  return { value, slope };
}

/**
 * Newton's method in exact arithmetic, from the double: one step roughly
 * squares the error, so the rounded result is as good as a double can be even
 * where the polynomial is ill-conditioned.
 */
function polishReal(c: bigint[], x: number): number {
  let value = x;
  for (let i = 0; i < 2; i++) {
    const r = fromNumber(value);
    const { value: v, slope: d } = homogeneous(c, r.num, r.den);
    if (d === 0n) break;
    // a/b − (V/bⁿ)/(D/bⁿ⁻¹) = (a·D − V) / (b·D)
    const next = toDouble(rational(r.num * d - v, r.den * d));
    if (!Number.isFinite(next)) break;
    value = next;
  }
  return value;
}

function exactReal(c: bigint[], x: number): Rational | undefined {
  return candidates(x).find((r) => homogeneous(c, r.num, r.den).value === 0n);
}

/** Whether P((x + iy)/b) = 0, in exact Gaussian integers. */
function complexZero(c: bigint[], x: bigint, y: bigint, b: bigint): boolean {
  let re = 0n;
  let im = 0n;
  let bPower = 1n;
  for (let i = c.length - 1; i >= 0; i--) {
    // Horner on bⁿ·P(z/b): acc = acc·z + cᵢ·bⁿ⁻ⁱ, with b powers growing from the top.
    [re, im] = [re * x - im * y, re * y + im * x];
    re += (c[i] as bigint) * bPower;
    bPower *= b;
  }
  return re === 0n && im === 0n;
}

function exactComplex(c: bigint[], z: C): { re: Rational; im: Rational } | undefined {
  for (const re of candidates(z.re)) {
    for (const im of candidates(z.im)) {
      if (im.num === 0n) continue;
      const b = re.den * im.den;
      if (complexZero(c, re.num * im.den, im.num * re.den, b)) return { re, im };
    }
  }
  return undefined;
}

const ZERO = rational(0n);

/**
 * How many distinct pairs ±iy (y > 0) are roots of P. Writing P(x) as
 * E(x²) + x·O(x²), P(iy) = 0 exactly when −y² is a root of both E and O, so
 * the pairs are the negative roots of gcd(E, O).
 */
function pureImaginaryPairs(p: Poly): number {
  const even = p.filter((_, i) => i % 2 === 0);
  const odd = p.filter((_, i) => i % 2 === 1);
  const common = gcdPoly(even, odd);
  return degree(common) < 1 ? 0 : countNegativeRoots(common);
}

/**
 * The roots of a polynomial: real ones ascending, then complex pairs. With
 * `exact` set the polynomial must be square-free, and the real roots are
 * counted exactly by Sturm's theorem; without it (for coefficients too large
 * for that to be quick) a root counts as real when its imaginary part is
 * within rounding of zero.
 */
export function rootsOf(poly: Poly, exact = true): Root[] {
  const p = monic(poly);
  const n = degree(p);
  if (n < 1) return [];
  if (n === 1) {
    const x = rational(-(p[0] as Rational).num, (p[0] as Rational).den);
    return [{ re: toDouble(x), im: 0, exactRe: x }];
  }
  // Scale x = 2^e·y so every root of the scaled polynomial lies in |y| ≤ 2 (Fujiwara's bound).
  let bound = 0;
  for (let k = 1; k <= n; k++) {
    const c = p[n - k] as Rational;
    if (c.num === 0n) continue;
    const log2 = (Math.log2(Math.abs(toDouble(c))) || 0) / k;
    bound = Math.max(bound, log2);
  }
  const e = Math.ceil(bound) + 1;
  const scaled = p.map((c, i) => toDouble(times2(c, (i - n) * e)));
  const found = aberth(scaled).map((z) => ({ re: z.re * 2 ** e, im: z.im * 2 ** e }));

  const whole = wholeCoefficients(p);
  const realCount = exact
    ? countRealRoots(p)
    : found.filter((z) => Math.abs(z.im) <= 1e-8 * (1 + Math.abs(z.re))).length;
  found.sort((a, b) => Math.abs(a.im) - Math.abs(b.im));
  const reals: Root[] = found.slice(0, realCount).map((z) => {
    const exact = exactReal(whole, z.re);
    return exact
      ? { re: toDouble(exact), im: 0, exactRe: exact }
      : { re: polishReal(whole, z.re), im: 0 };
  });
  reals.sort((a, b) => a.re - b.re);

  // Pair each root above the real axis with the one below nearest its mirror
  // image. Sorting by real part and pairing neighbours mixed up pairs such as
  // 1 ± i and 1 ± 2i, whose real parts differ only by rounding.
  const nonReal = found.slice(realCount).sort((a, b) => b.im - a.im);
  const upper = nonReal.slice(0, nonReal.length / 2);
  const lower = nonReal.slice(nonReal.length / 2);
  const pairs: C[] = upper.map((a) => {
    let best = 0;
    lower.forEach((b, j) => {
      const mate = lower[best] as C;
      if (Math.hypot(b.re - a.re, b.im + a.im) < Math.hypot(mate.re - a.re, mate.im + a.im))
        best = j;
    });
    const b = lower.splice(best, 1)[0] ?? { re: a.re, im: -a.im };
    return { re: (a.re + b.re) / 2, im: (a.im - b.im) / 2 };
  });
  // Pure imaginary pairs ±iy are counted exactly; they are the pairs whose
  // real part is smallest beside their size, and their real part is exactly 0.
  const imaginaryCount = exact ? pureImaginaryPairs(p) : 0;
  const byRealShare = pairs
    .slice()
    .sort(
      (a, b) => Math.abs(a.re) / Math.hypot(a.re, a.im) - Math.abs(b.re) / Math.hypot(b.re, b.im),
    );
  for (const z of byRealShare.slice(0, imaginaryCount)) z.re = 0;
  pairs.sort((a, b) => a.re - b.re || a.im - b.im);

  const complex: Root[] = [];
  for (const z of pairs) {
    const exact = exactComplex(whole, z);
    if (exact) {
      const re = toDouble(exact.re);
      const im = Math.abs(toDouble(exact.im));
      const exactIm = exact.im.num < 0n ? rational(-exact.im.num, exact.im.den) : exact.im;
      complex.push(
        { re, im, exactRe: exact.re, exactIm },
        { re, im: -im, exactRe: exact.re, exactIm: rational(-exactIm.num, exactIm.den) },
      );
    } else if (z.re === 0) {
      complex.push({ ...z, exactRe: ZERO }, { re: 0, im: -z.im, exactRe: ZERO });
    } else {
      complex.push(z, { re: z.re, im: -z.im });
    }
  }
  return [...reals, ...complex];
}
