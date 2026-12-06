/**
 * Polynomials with exact rational coefficients, lowest power first:
 * [c0, c1, c2] is c0 + c1·x + c2·x². Private to the engine.
 */
import { add, divide, multiply, rational, subtract, type Rational } from '@/engines/rational';

export type Poly = Rational[];

const ZERO = rational(0n);

export function trim(p: Poly): Poly {
  let end = p.length;
  while (end > 0 && p[end - 1]?.num === 0n) end--;
  return p.slice(0, end);
}

/** Degree; -1 for the zero polynomial. */
export function degree(p: Poly): number {
  return trim(p).length - 1;
}

function lead(p: Poly): Rational {
  return p[p.length - 1] ?? ZERO;
}

export function derivative(p: Poly): Poly {
  return trim(p.slice(1).map((c, i) => multiply(c, rational(BigInt(i + 1)))));
}

export function subtractPoly(a: Poly, b: Poly): Poly {
  const out: Poly = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    out.push(subtract(a[i] ?? ZERO, b[i] ?? ZERO));
  }
  return trim(out);
}

export function divMod(a: Poly, b: Poly): { quotient: Poly; remainder: Poly } {
  const divisor = trim(b);
  let remainder = trim(a);
  if (divisor.length === 0) throw new RangeError('polynomial division by zero');
  const quotient: Poly = Array.from(
    { length: Math.max(0, remainder.length - divisor.length + 1) },
    () => ZERO,
  );
  while (remainder.length >= divisor.length) {
    const shift = remainder.length - divisor.length;
    const factor = divide(lead(remainder), lead(divisor));
    quotient[shift] = factor;
    const next = remainder.slice();
    divisor.forEach((c, i) => {
      next[i + shift] = subtract(next[i + shift] ?? ZERO, multiply(factor, c));
    });
    remainder = trim(next);
  }
  return { quotient: trim(quotient), remainder };
}

export function monic(p: Poly): Poly {
  const t = trim(p);
  const l = lead(t);
  return t.map((c) => divide(c, l));
}

export function gcdPoly(a: Poly, b: Poly): Poly {
  let x = trim(a);
  let y = trim(b);
  while (y.length > 0) [x, y] = [y, divMod(x, y).remainder];
  return x.length === 0 ? x : monic(x);
}

export function evaluate(p: Poly, x: Rational): Rational {
  let value = ZERO;
  for (let i = p.length - 1; i >= 0; i--) value = add(multiply(value, x), p[i] ?? ZERO);
  return value;
}

/**
 * Yun's square-free decomposition: monic factors f₁, f₂, … with no repeated
 * roots, such that p is (up to a constant) f₁·f₂²·f₃³…. Constant factors are
 * left out; each entry carries the power it appears with.
 */
export function squareFree(p: Poly): { factor: Poly; multiplicity: number }[] {
  const f = monic(p);
  const out: { factor: Poly; multiplicity: number }[] = [];
  if (degree(f) < 1) return out;
  const fPrime = derivative(f);
  const a0 = gcdPoly(f, fPrime);
  let b = divMod(f, a0).quotient;
  let c = divMod(fPrime, a0).quotient;
  let d = subtractPoly(c, derivative(b));
  for (let i = 1; degree(b) >= 1; i++) {
    const a = d.length === 0 ? monic(b) : gcdPoly(b, d);
    if (degree(a) >= 1) out.push({ factor: a, multiplicity: i });
    b = divMod(b, a).quotient;
    c = divMod(d, a).quotient;
    d = subtractPoly(c, derivative(b));
  }
  return out;
}

function sign(r: Rational): number {
  return r.num > 0n ? 1 : r.num < 0n ? -1 : 0;
}

function signChanges(signs: number[]): number {
  let changes = 0;
  let previous = 0;
  for (const value of signs) {
    if (value === 0) continue;
    if (previous !== 0 && value !== previous) changes++;
    previous = value;
  }
  return changes;
}

/** The number of distinct real roots, exactly, by Sturm's theorem. */
export function countRealRoots(p: Poly): number {
  const live = sturmChain(p);
  const atPlus = live.map((q) => sign(lead(q)));
  const atMinus = live.map((q) => sign(lead(q)) * (degree(q) % 2 === 0 ? 1 : -1));
  return signChanges(atMinus) - signChanges(atPlus);
}

/** The number of distinct negative real roots, exactly, by Sturm's theorem. */
export function countNegativeRoots(p: Poly): number {
  let q = trim(p);
  // A root at 0 would sit on the end of the interval; it is not negative anyway.
  while (q.length > 1 && q[0]?.num === 0n) q = q.slice(1);
  const live = sturmChain(q);
  const atZero = live.map((r) => sign(r[0] ?? ZERO));
  const atMinus = live.map((r) => sign(lead(r)) * (degree(r) % 2 === 0 ? 1 : -1));
  return signChanges(atMinus) - signChanges(atZero);
}

function sturmChain(p: Poly): Poly[] {
  const chain: Poly[] = [trim(p), derivative(p)];
  for (;;) {
    const previous = chain[chain.length - 2] ?? [];
    const current = chain[chain.length - 1] ?? [];
    if (current.length === 0) break;
    const r = divMod(previous, current).remainder;
    if (r.length === 0) break;
    chain.push(r.map((c) => rational(-c.num, c.den)));
  }
  return chain.filter((q) => q.length > 0);
}
