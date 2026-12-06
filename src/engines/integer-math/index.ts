/**
 * Integer-math engine: exact whole-number arithmetic on BigInt.
 *
 * Parsing of whole numbers typed by a person, greatest common divisor and
 * least common multiple with Euclid's steps, modular powers, primality
 * (Miller-Rabin), factorization (trial division then Pollard-Brent rho) and
 * the neighbouring primes. Used by the fraction, GCD/LCM, prime, modulo and
 * factorial calculators and by the rational engine. Everything is synchronous,
 * dependency-free and returns facts, not sentences.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

const INTEGER = /^[+-]?\d+$/;
const DECIMAL = /^[+-]?\d*\.\d+$/;
/**
 * Spaces (including no-break and thin spaces) and underscores between digits.
 * No lookbehind: Safari before 16.4 cannot compile one.
 */
const DIGIT_GROUPING = /(\d)[\s_   ]+(?=\d)/g;

/**
 * Reads a whole number as a person types it: an optional sign, digits, and
 * optional spaces or underscores between digit groups. Throws a ToolError for
 * anything else, and for more than `maxDigits` digits.
 */
export function parseInteger(text: string, maxDigits = 1000): bigint {
  const trimmed = text.trim();
  if (trimmed === '') throw new ToolError(s.empty);
  const compact = trimmed.replace(DIGIT_GROUPING, '$1').replace(/^\+/, '');
  if (!INTEGER.test(compact)) {
    const shown = trimmed.length > 40 ? `${trimmed.slice(0, 40)}…` : trimmed;
    throw new ToolError(s.notAnInteger(shown), {
      detail: DECIMAL.test(compact) ? s.decimalDetail : s.notAnIntegerDetail,
    });
  }
  const digits = compact.replace(/^-/, '').replace(/^0+(?=\d)/, '').length;
  if (digits > maxDigits) {
    throw new ToolError(s.tooManyDigits(maxDigits), { detail: s.tooManyDigitsDetail });
  }
  return BigInt(compact);
}

export function abs(n: bigint): bigint {
  return n < 0n ? -n : n;
}

/** Number of decimal digits in |n|; 0 has one digit. */
export function digitCount(n: bigint): number {
  return abs(n).toString().length;
}

/** Greatest common divisor, always non-negative. gcd(0, 0) is 0 by convention. */
export function gcd(a: bigint, b: bigint): bigint {
  let x = abs(a);
  let y = abs(b);
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

/** Least common multiple, always non-negative; 0 when either is 0. */
export function lcm(a: bigint, b: bigint): bigint {
  if (a === 0n || b === 0n) return 0n;
  return abs((a / gcd(a, b)) * b);
}

export type EuclidStep = { dividend: bigint; divisor: bigint; quotient: bigint; remainder: bigint };

/** The division steps of Euclid's algorithm on |a| and |b|, ending with remainder 0. */
export function euclidSteps(a: bigint, b: bigint): EuclidStep[] {
  const steps: EuclidStep[] = [];
  let x = abs(a);
  let y = abs(b);
  if (x < y) [x, y] = [y, x];
  while (y !== 0n) {
    const quotient = x / y;
    const remainder = x % y;
    steps.push({ dividend: x, divisor: y, quotient, remainder });
    [x, y] = [y, remainder];
  }
  return steps;
}

/** ⌊√n⌋ for n >= 0, by Newton's method on exact integers. */
export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new RangeError('isqrt of a negative number');
  if (n < 2n) return n;
  // Start above the root: 2^ceil(bits/2) >= √n.
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

/** The exact square root of n when n is a perfect square, else null. */
export function exactSqrt(n: bigint): bigint | null {
  if (n < 0n) return null;
  const root = isqrt(n);
  return root * root === n ? root : null;
}

/** base^exponent mod modulus for exponent >= 0 and modulus >= 1. */
export function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  if (modulus === 1n) return 0n;
  let result = 1n;
  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    e >>= 1n;
    b = (b * b) % modulus;
  }
  return result;
}

const SIEVE_LIMIT = 10_000;

function sieve(limit: number): number[] {
  const composite = new Uint8Array(limit + 1);
  const primes: number[] = [];
  for (let i = 2; i <= limit; i++) {
    if (composite[i]) continue;
    primes.push(i);
    for (let j = i * i; j <= limit; j += i) composite[j] = 1;
  }
  return primes;
}

let smallPrimeCache: bigint[] | undefined;
function smallPrimes(): bigint[] {
  smallPrimeCache ??= sieve(SIEVE_LIMIT).map(BigInt);
  return smallPrimeCache;
}

/** The first 13 primes as witnesses decide every n below this bound exactly. */
const DETERMINISTIC_BOUND = 3_317_044_064_679_887_385_961_981n;
const WITNESSES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
/** Extra witnesses above the bound: each lets a composite through with odds below 1 in 4. */
const EXTRA_WITNESSES = [43n, 47n, 53n, 59n, 61n, 67n, 71n, 73n, 79n, 83n, 89n, 97n];

export type PrimalityResult = {
  prime: boolean;
  /**
   * False only for a "prime" verdict above 3.3 × 10^24, where Miller-Rabin
   * with 25 fixed witnesses is overwhelmingly likely but not proven right.
   * A "composite" verdict is always certain.
   */
  certain: boolean;
};

function millerRabin(n: bigint, witness: bigint, d: bigint, r: number): boolean {
  let x = modPow(witness, d, n);
  if (x === 1n || x === n - 1n) return true;
  for (let i = 1; i < r; i++) {
    x = (x * x) % n;
    if (x === n - 1n) return true;
  }
  return false;
}

export function primality(n: bigint): PrimalityResult {
  if (n < 2n) return { prime: false, certain: true };
  for (const p of smallPrimes()) {
    if (n === p) return { prime: true, certain: true };
    if (n % p === 0n) return { prime: false, certain: true };
  }
  const limit = BigInt(SIEVE_LIMIT);
  if (n < limit * limit) return { prime: true, certain: true };
  let d = n - 1n;
  let r = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    r++;
  }
  const certain = n < DETERMINISTIC_BOUND;
  const witnesses = certain ? WITNESSES : [...WITNESSES, ...EXTRA_WITNESSES];
  for (const witness of witnesses) {
    if (!millerRabin(n, witness, d, r)) return { prime: false, certain: true };
  }
  return { prime: true, certain };
}

export function isPrime(n: bigint): boolean {
  return primality(n).prime;
}

/** Pollard-Brent rho: a non-trivial factor of the odd composite n, or null within the step budget. */
function rho(n: bigint, c: bigint, budget: { steps: number }): bigint | null {
  const f = (v: bigint) => (v * v + c) % n;
  const batch = 64;
  let y = 2n;
  let x = y;
  let ys = y;
  let g = 1n;
  let q = 1n;
  let r = 1;
  while (g === 1n) {
    x = y;
    for (let i = 0; i < r; i++) y = f(y);
    let k = 0;
    while (k < r && g === 1n) {
      ys = y;
      const run = Math.min(batch, r - k);
      for (let i = 0; i < run; i++) {
        y = f(y);
        q = (q * abs(x - y)) % n;
      }
      budget.steps -= run;
      g = gcd(q, n);
      k += batch;
    }
    r *= 2;
    if (g === 1n && budget.steps <= 0) return null;
  }
  if (g === n) {
    do {
      ys = f(ys);
      g = gcd(abs(x - ys), n);
      budget.steps--;
    } while (g === 1n && budget.steps > 0);
  }
  return g === 1n || g === n ? null : g;
}

export type Factorization = {
  /** Prime factors in ascending order with their exponents. */
  factors: { prime: bigint; exponent: number }[];
  /** Composite parts that could not be split within the step budget, ascending. */
  unfactored: bigint[];
  /** False when a factor above 3.3 × 10^24 is only a probable prime. */
  certain: boolean;
};

/** Default work allowance for rho, in modular multiplications: well under a second. */
export const DEFAULT_FACTOR_BUDGET = 60_000;

/**
 * Factorizes |n| for |n| >= 2: trial division by the primes below 10,000,
 * then Pollard-Brent rho within `budget` steps. What is left unsplit is
 * reported in `unfactored`, never guessed.
 */
export function factorize(n: bigint, budget = DEFAULT_FACTOR_BUDGET): Factorization {
  let rest = abs(n);
  const found = new Map<bigint, number>();
  const unfactored: bigint[] = [];
  let certain = true;
  const add = (p: bigint) => found.set(p, (found.get(p) ?? 0) + 1);

  for (const p of smallPrimes()) {
    if (p * p > rest) break;
    while (rest % p === 0n) {
      add(p);
      rest /= p;
    }
  }
  const allowance = { steps: budget };
  const pending: bigint[] = rest > 1n ? [rest] : [];
  while (pending.length > 0) {
    const m = pending.pop() as bigint;
    const verdict = primality(m);
    if (verdict.prime) {
      add(m);
      if (!verdict.certain) certain = false;
      continue;
    }
    let factor: bigint | null = null;
    for (let c = 1n; c <= 5n && factor === null && allowance.steps > 0; c++) {
      factor = rho(m, c, allowance);
    }
    if (factor === null) unfactored.push(m);
    else pending.push(factor, m / factor);
  }
  const factors = [...found.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([prime, exponent]) => ({ prime, exponent }));
  unfactored.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return { factors, unfactored, certain };
}

/** The smallest prime strictly greater than n. */
export function nextPrime(n: bigint): bigint {
  if (n < 2n) return 2n;
  let candidate = n + 1n;
  if (candidate > 2n && (candidate & 1n) === 0n) candidate++;
  while (!isPrime(candidate)) candidate += 2n;
  return candidate;
}

/** The largest prime strictly less than n, or null when n <= 2. */
export function previousPrime(n: bigint): bigint | null {
  if (n <= 2n) return null;
  if (n === 3n) return 2n;
  let candidate = n - 1n;
  if ((candidate & 1n) === 0n) candidate--;
  while (!isPrime(candidate)) candidate -= 2n;
  return candidate;
}
