import { isqrt } from '@/engines/integer-math';
import { timesTenTo } from '@/engines/number-display';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs, Operation } from './options';
import { s } from './strings';

/** Most significant digits an input may have. */
export const MAX_DIGITS = 10_000;
/** Inputs must lie between 10^-MAX_EXPONENT and 10^MAX_EXPONENT. */
export const MAX_EXPONENT = 10_000;
/** Most digits an exact power may have. */
export const MAX_RESULT_DIGITS = 10_000;
/** Most significant digits a rounded result may have; past this, fractional powers get slow. */
export const MAX_PRECISION = 300;

/**
 * Exact arbitrary-precision decimal backed by native `BigInt`: value = `coeff * 10^exp`.
 * Normalized so `0` has `coeff = 0n, exp = 0, sigDigits = 1`, and non-zero values have no
 * trailing decimal zeros in `coeff`.
 */
export class BigDecimal {
  readonly coeff: bigint;
  readonly exp: number;
  /** Base-10 exponent of the most significant digit (`0` for zero). */
  readonly e: number;
  private readonly sigDigits: number;

  constructor(coeff: bigint, exp: number, sigDigits: number) {
    this.coeff = coeff;
    this.exp = exp;
    this.sigDigits = sigDigits;
    this.e = coeff === 0n ? 0 : exp + sigDigits - 1;
  }

  static from(value: BigDecimal | string): BigDecimal {
    return typeof value === 'string' ? parseRaw(value) : value;
  }

  isZero(): boolean {
    return this.coeff === 0n;
  }

  isNegative(): boolean {
    return this.coeff < 0n;
  }

  isPositive(): boolean {
    return this.coeff > 0n;
  }

  isInteger(): boolean {
    return this.exp >= 0;
  }

  decimalPlaces(): number {
    return this.exp < 0 ? -this.exp : 0;
  }

  sd(): number {
    return this.sigDigits;
  }

  abs(): BigDecimal {
    return this.coeff < 0n ? new BigDecimal(-this.coeff, this.exp, this.sigDigits) : this;
  }

  neg(): BigDecimal {
    return this.coeff === 0n ? ZERO : new BigDecimal(-this.coeff, this.exp, this.sigDigits);
  }

  plus(other: BigDecimal | string): BigDecimal {
    const b = BigDecimal.from(other);
    if (this.coeff === 0n) return b;
    if (b.coeff === 0n) return this;
    if (this.exp === b.exp) return normalize(this.coeff + b.coeff, this.exp);
    if (this.exp > b.exp) {
      return normalize(this.coeff * pow10(this.exp - b.exp) + b.coeff, b.exp);
    }
    return normalize(this.coeff + b.coeff * pow10(b.exp - this.exp), this.exp);
  }

  minus(other: BigDecimal | string): BigDecimal {
    return this.plus(BigDecimal.from(other).neg());
  }

  times(other: BigDecimal | string): BigDecimal {
    const b = BigDecimal.from(other);
    if (this.coeff === 0n || b.coeff === 0n) return ZERO;
    return normalize(this.coeff * b.coeff, this.exp + b.exp);
  }

  cmp(other: BigDecimal | string): -1 | 0 | 1 {
    const b = BigDecimal.from(other);
    if (this.coeff === 0n) return b.coeff === 0n ? 0 : b.coeff > 0n ? -1 : 1;
    if (b.coeff === 0n) return this.coeff > 0n ? 1 : -1;
    const negA = this.coeff < 0n;
    const negB = b.coeff < 0n;
    if (negA !== negB) return negA ? -1 : 1;
    if (this.e !== b.e) {
      const mag = this.e > b.e ? 1 : -1;
      return negA ? (-mag as -1 | 1) : (mag as -1 | 1);
    }
    let aScaled = this.coeff;
    let bScaled = b.coeff;
    if (this.exp > b.exp) aScaled *= pow10(this.exp - b.exp);
    else if (b.exp > this.exp) bScaled *= pow10(b.exp - this.exp);
    return aScaled === bScaled ? 0 : aScaled > bScaled ? 1 : -1;
  }

  eq(other: BigDecimal | string): boolean {
    return this.cmp(other) === 0;
  }

  lte(other: BigDecimal | string): boolean {
    return this.cmp(other) <= 0;
  }

  gte(other: BigDecimal | string): boolean {
    return this.cmp(other) >= 0;
  }

  /** Rounds half away from zero (`ROUND_HALF_UP`) to `significant` significant digits. */
  toSignificantDigits(significant: number): BigDecimal {
    if (this.coeff === 0n || this.sigDigits <= significant) return this;
    const excess = this.sigDigits - significant;
    const unit = pow10(excess);
    const neg = this.coeff < 0n;
    const abs = neg ? -this.coeff : this.coeff;
    let q = abs / unit;
    const rem = abs % unit;
    if (rem * 2n >= unit) q += 1n;
    return normalize(neg ? -q : q, this.exp + excess);
  }

  toFixed(): string {
    if (this.coeff === 0n) return '0';
    const neg = this.coeff < 0n;
    const digits = (neg ? -this.coeff : this.coeff).toString();
    const sign = neg ? '-' : '';
    if (this.exp >= 0) return `${sign}${digits}${'0'.repeat(this.exp)}`;
    const point = digits.length + this.exp;
    if (point > 0) return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
    return `${sign}0.${'0'.repeat(-point)}${digits}`;
  }

  toExponential(): string {
    if (this.coeff === 0n) return '0e+0';
    const neg = this.coeff < 0n;
    const digits = (neg ? -this.coeff : this.coeff).toString();
    const sign = neg ? '-' : '';
    const mantissa = digits.length === 1 ? digits : `${digits[0]}.${digits.slice(1)}`;
    const expStr = this.e >= 0 ? `+${this.e}` : String(this.e);
    return `${sign}${mantissa}e${expStr}`;
  }

  toNumber(): number {
    if (this.coeff === 0n) return 0;
    return Number(this.toSignificantDigits(17).toExponential());
  }
}

export type Big = BigDecimal;

const ZERO = new BigDecimal(0n, 0, 1);
const ONE = new BigDecimal(1n, 0, 1);
const TWO = new BigDecimal(2n, 0, 1);

function pow10(n: number): bigint {
  return 10n ** BigInt(n);
}

function normalize(coeff: bigint, exp: number): BigDecimal {
  if (coeff === 0n) return ZERO;
  const neg = coeff < 0n;
  const str = (neg ? -coeff : coeff).toString();
  let end = str.length;
  while (end > 1 && str.charCodeAt(end - 1) === 48) end -= 1;
  if (end === str.length) return new BigDecimal(coeff, exp, str.length);
  const stripped = str.length - end;
  const trimmed = BigInt(str.slice(0, end));
  return new BigDecimal(neg ? -trimmed : trimmed, exp + stripped, end);
}

function parseRaw(compact: string, limit?: { maxDigits: number; name: string }): BigDecimal {
  let idx = 0;
  let neg = false;
  if (compact[0] === '-') {
    neg = true;
    idx = 1;
  } else if (compact[0] === '+') {
    idx = 1;
  }
  const eIndex = compact.search(/[eE]/);
  const mantissa = eIndex === -1 ? compact.slice(idx) : compact.slice(idx, eIndex);
  const expOffset = eIndex === -1 ? 0 : Number(compact.slice(eIndex + 1));
  const dot = mantissa.indexOf('.');
  const raw = dot === -1 ? mantissa : mantissa.slice(0, dot) + mantissa.slice(dot + 1);
  const fracLen = dot === -1 ? 0 : mantissa.length - dot - 1;
  let start = 0;
  while (start < raw.length && raw.charCodeAt(start) === 48) start += 1;
  if (start === raw.length) return ZERO;
  let end = raw.length;
  while (end > start + 1 && raw.charCodeAt(end - 1) === 48) end -= 1;
  const digits = raw.slice(start, end);
  if (limit && digits.length > limit.maxDigits) {
    throw new ToolError(s.tooManyDigits(limit.name, limit.maxDigits), { detail: s.limitDetail });
  }
  const trailingZeros = raw.length - end;
  const exp = expOffset - fracLen + trailingZeros;
  const coeff = BigInt(digits);
  return new BigDecimal(neg ? -coeff : coeff, exp, digits.length);
}

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/** Reads a number as typed: sign, digits, point, exponent; spaces and underscores between digits. */
export function parseBig(text: string, name: string): Big {
  const trimmed = text.trim();
  if (!trimmed) throw new ToolError(s.empty(name));
  const compact = trimmed.replace(/^[−–]/, '-').replace(/(\d)[\s_]+(?=\d)/g, '$1');
  if (!NUMBER.test(compact)) {
    throw new ToolError(s.notANumber(name), { detail: s.notANumberDetail });
  }
  const exponentPart = /e([+-]?\d+)$/i.exec(compact)?.[1];
  // A written exponent too long for a double is out of range whatever the digits are.
  if (exponentPart !== undefined && exponentPart.replace(/^[+-]?0*/, '').length > 9) {
    throw new ToolError(s.exponentTooLarge(name, MAX_EXPONENT), { detail: s.limitDetail });
  }
  const value = parseRaw(compact, { maxDigits: MAX_DIGITS, name });
  if (value.isZero()) return ZERO;
  if (Math.abs(value.e) > MAX_EXPONENT) {
    throw new ToolError(s.exponentTooLarge(name, MAX_EXPONENT), { detail: s.limitDetail });
  }
  return value;
}

/** Exact division rounded half-up to `precision` significant digits, with exactness tracking. */
function divideRounded(a: Big, b: Big, precision: number): { value: Big; exact: boolean } {
  if (a.isZero()) return { value: ZERO, exact: true };
  const neg = a.coeff < 0n !== b.coeff < 0n;
  const ac = a.coeff < 0n ? -a.coeff : a.coeff;
  const bc = b.coeff < 0n ? -b.coeff : b.coeff;
  const delta = precision + 1 - (a.sd() - b.sd());
  let num = ac;
  let den = bc;
  if (delta >= 0) num *= pow10(delta);
  else den *= pow10(-delta);
  const resExp = a.exp - b.exp - delta;
  const q = num / den;
  const rem = num % den;
  const qLen = q.toString().length;
  const excess = qLen - precision;
  if (excess <= 0) {
    return { value: normalize(neg ? -q : q, resExp), exact: rem === 0n };
  }
  const scale = pow10(excess);
  let qHigh = q / scale;
  const qLow = q % scale;
  const exact = qLow === 0n && rem === 0n;
  if (2n * (qLow * den + rem) >= scale * den) qHigh += 1n;
  return { value: normalize(neg ? -qHigh : qHigh, resExp + excess), exact };
}

/** Truncating integer quotient and remainder with the sign of `a`. */
function divmodExact(a: Big, b: Big): { quotient: Big; remainder: Big } {
  if (a.isZero()) return { quotient: ZERO, remainder: ZERO };
  const eMin = Math.min(a.exp, b.exp);
  const aScaled = a.exp === eMin ? a.coeff : a.coeff * pow10(a.exp - eMin);
  const bScaled = b.exp === eMin ? b.coeff : b.coeff * pow10(b.exp - eMin);
  const q = aScaled / bScaled;
  const r = aScaled - q * bScaled;
  return {
    quotient: normalize(q, 0),
    remainder: normalize(r, eMin),
  };
}

/**
 * √a correctly rounded (half up) to `precision` significant digits, using
 * BigInt Newton square roots.
 */
export function sqrtRounded(a: Big, precision: number): { value: Big; exact: boolean } {
  if (a.isZero()) return { value: ZERO, exact: true };
  // a = coefficient × 10^exponent with an even exponent.
  let exponent = a.exp;
  let coefficient = a.coeff;
  if (exponent % 2 !== 0) {
    coefficient *= 10n;
    exponent -= 1;
  }
  const rootDigits = Math.ceil(coefficient.toString().length / 2);
  const shift = Math.max(0, precision + 2 - rootDigits);
  const scaled = coefficient * pow10(2 * shift);
  let root = isqrt(scaled);
  const exact = root * root === scaled;
  let resultExponent = exponent / 2 - shift;
  const excess = root.toString().length - precision;
  if (excess > 0) {
    const unit = pow10(excess);
    const rest = root % unit;
    root /= unit;
    // Half up; when the root is inexact a remainder of exactly half is really above it.
    if (rest * 2n >= unit) root += 1n;
    resultExponent += excess;
  }
  const value = normalize(root, resultExponent);
  return { value, exact: exact && value.times(value).eq(a) };
}

/** log10 |a^b|, roughly, without computing the power. */
function powerMagnitude(a: Big, b: Big): number {
  const absA = a.abs();
  if (absA.eq(ONE)) return 0;
  // Close to 1: keep full precision of (|a| - 1) so 1.000…0001 to a vast power is still caught.
  if (absA.e === 0 || absA.e === -1) {
    const d = absA.minus(ONE);
    if (d.e <= -6) {
      const mD = Number(d.toSignificantDigits(15).toExponential().split('e')[0]);
      const mB = Number(b.toSignificantDigits(15).toExponential().split('e')[0]);
      const expSum = d.e + b.e;
      if (expSum > 300) return Math.sign(mD * mB) * Infinity;
      if (expSum < -300) return 0;
      return ((mD * mB) / Math.LN10) * 10 ** expSum;
    }
  }
  const mA = Number(absA.toSignificantDigits(15).toExponential().split('e')[0]);
  const log10A = absA.e + Math.log10(mA);
  if (b.e > 15) return Math.sign(log10A) * (b.isNegative() ? -1 : 1) * Infinity;
  return log10A * b.toNumber();
}

// --- High-precision BigInt transcendental core (for fractional and negative powers) ---

const logConstantsCache = new Map<number, { ln2: bigint; ln10: bigint }>();

/** Computes `atanh(1 / q)` scaled by `2^scaleBits` for small integer `q >= 3`. */
function atanhInvInt(q: bigint, scaleBits: number): bigint {
  const one = 1n << BigInt(scaleBits);
  const q2 = q * q;
  let term = one / q;
  let sum = term;
  let k = 3n;
  while (term !== 0n) {
    term /= q2;
    const delta = term / k;
    if (delta === 0n) break;
    sum += delta;
    k += 2n;
  }
  return sum;
}

function logConstants(scaleBits: number): { ln2: bigint; ln10: bigint } {
  const cached = logConstantsCache.get(scaleBits);
  if (cached) return cached;
  // 2 = (4/3)^2 * (9/8) => ln(2) = 4*atanh(1/7) + 2*atanh(1/17); ln(10) = 3*ln(2) + 2*atanh(1/9)
  const ln2 = (atanhInvInt(7n, scaleBits) << 2n) + (atanhInvInt(17n, scaleBits) << 1n);
  const ln10 = 3n * ln2 + (atanhInvInt(9n, scaleBits) << 1n);
  const entry = { ln2, ln10 };
  logConstantsCache.set(scaleBits, entry);
  return entry;
}

/** Converts a `BigDecimal` to signed fixed-point scaled by `2^scaleBits`. */
function decimalToFixed(x: Big, scaleBits: number): bigint {
  if (x.isZero()) return 0n;
  const neg = x.coeff < 0n;
  const c = neg ? -x.coeff : x.coeff;
  let fixed: bigint;
  if (x.exp >= 0) {
    fixed = (c * pow10(x.exp)) << BigInt(scaleBits);
  } else {
    const den = pow10(-x.exp);
    const num = c << BigInt(scaleBits);
    fixed = (num + (den >> 1n)) / den;
  }
  return neg ? -fixed : fixed;
}

/** Computes `ln(a)` scaled by `2^scaleBits` for `a > 0` using argument reduction + atanh. */
function lnPositiveToFixed(a: Big, workDigits: number, scaleBits: number): bigint {
  const one = 1n << BigInt(scaleBits);
  const { ln2, ln10 } = logConstants(scaleBits);
  // Write a = m * 10^(a.e) with 1 <= m < 10, keeping workDigits + 10 digits of m.
  const trimmed = a.toSignificantDigits(workDigits + 10);
  const mShift = trimmed.sd() - 1; // m = coeff / 10^mShift in [1, 10)
  const den = pow10(mShift);
  let m = ((trimmed.coeff << BigInt(scaleBits)) + (den >> 1n)) / den;

  // Reduce m into [0.75, 1.5] by powers of 2.
  let k2 = 0n;
  const hi = (one * 3n) >> 1n;
  while (m > hi) {
    m >>= 1n;
    k2 += 1n;
  }

  // 8 square roots bring |m - 1| < 2^-9, so atanh converges at ~20 bits/term.
  const roots = 8;
  const shiftBig = BigInt(scaleBits);
  for (let i = 0; i < roots; i += 1) {
    m = isqrt(m << shiftBig);
  }
  const t = ((m - one) << shiftBig) / (m + one);
  const t2 = (t * t) >> shiftBig;
  let term = t;
  let sum = t;
  let k = 3n;
  while (true) {
    term = (term * t2) >> shiftBig;
    const delta = term / k;
    if (delta === 0n) break;
    sum += delta;
    k += 2n;
  }
  const lnM = (sum << BigInt(roots + 1)) + k2 * ln2;
  return lnM + BigInt(trimmed.e) * ln10;
}

/** Computes `ln(1 + d)` as a `BigDecimal` to `workDigits` sig digits for `|d| < 1e-4`. */
function lnOnePlusSmall(d: Big, workDigits: number): Big {
  const p = workDigits + 16;
  const t = divideRounded(d, TWO.plus(d), p).value;
  // t = tInt * 10^(t.e - p) with ~p significant digits.
  const tShift = t.exp - (t.e - p);
  const tInt = tShift >= 0 ? t.coeff * pow10(tShift) : t.coeff / pow10(-tShift);
  const stepExp = 2 * p - 2 * t.e;
  // If t^2 is below 10^-(p + 2), 2*t already has more than p significant digits.
  if (-2 * t.e > p + 2) return normalize(2n * tInt, t.e - p);
  const t2Div = pow10(stepExp);
  const tSq = tInt * tInt;
  let term = tInt;
  let sum = tInt;
  let k = 3n;
  while (true) {
    term = (term * tSq) / t2Div;
    const delta = term / k;
    if (delta === 0n) break;
    sum += delta;
    k += 2n;
  }
  return normalize(2n * sum, t.e - p);
}

/** Computes `exp(yFixed / 2^scaleBits)` rounded half-up to `digits` significant digits. */
function expFixedToDecimal(
  yFixed: bigint,
  scaleBits: number,
  digits: number,
): { value: Big; ambiguous: boolean } {
  const { ln10 } = logConstants(scaleBits);
  const shiftBig = BigInt(scaleBits);
  const one = 1n << shiftBig;
  // Reduce y = k10 * ln(10) + r with |r| <= ln(10)/2, so exp(r) lies in [0.316, 3.162].
  const k10 = (yFixed >= 0n ? yFixed + (ln10 >> 1n) : yFixed - (ln10 >> 1n)) / ln10;
  const r = yFixed - k10 * ln10;

  // Halve r 10 times so |z| < 2^-9, then Taylor-sum exp(z) and square 10 times.
  const halves = 10;
  const z = r >> BigInt(halves);
  let term = one;
  let sum = one;
  let k = 1n;
  while (true) {
    term = (term * z) >> shiftBig;
    term /= k;
    if (term === 0n) break;
    sum += term;
    k += 1n;
  }
  for (let i = 0; i < halves; i += 1) {
    sum = (sum * sum) >> shiftBig;
  }

  // Convert exp(r) * 10^k10 to decimal with 10 extra guard digits for half-up rounding.
  const extra = 10;
  const decPlaces = digits + extra;
  const decInt = (sum * pow10(decPlaces) + (one >> 1n)) >> shiftBig;
  const decStr = decInt.toString();
  const excess = decStr.length - digits;
  const baseExp = Number(k10) - decPlaces;
  if (excess <= 0) {
    return { value: normalize(decInt, baseExp), ambiguous: false };
  }
  const unit = pow10(excess);
  let high = decInt / unit;
  const rem = decInt % unit;
  const half = unit >> 1n;
  const distToHalf = rem >= half ? rem - half : half - rem;
  // If remainder sits right on the rounding boundary within fixed-point noise, retry wider.
  const ambiguous = distToHalf <= 4n;
  if (rem * 2n >= unit) high += 1n;
  return { value: normalize(high, baseExp + excess), ambiguous };
}

/** Computes `|a|^b` for `a > 0, a !== 1, b !== 0` rounded to `digits` significant digits. */
function powApprox(absA: Big, b: Big, digits: number): Big {
  for (let guard = 26; guard <= 86; guard += 30) {
    const workDigits = digits + guard;
    const scaleBits = Math.ceil((workDigits + 10) * 3.321928095) + 40;
    let yFixed: bigint;
    const nearOne = (absA.e === 0 || absA.e === -1) && absA.minus(ONE).e <= -5;
    if (nearOne) {
      const lnADec = lnOnePlusSmall(absA.minus(ONE), workDigits);
      const yDec = b.times(lnADec);
      if (yDec.e < -(digits + 12)) return ONE;
      yFixed = decimalToFixed(yDec, scaleBits);
    } else {
      const lnAFixed = lnPositiveToFixed(absA, workDigits, scaleBits);
      const bTrimmed = b.toSignificantDigits(workDigits + 10);
      const shift = bTrimmed.exp;
      if (shift >= 0) {
        yFixed = lnAFixed * bTrimmed.coeff * pow10(shift);
      } else {
        const den = pow10(-shift);
        const prod = lnAFixed * bTrimmed.coeff;
        yFixed = prod >= 0n ? (prod + (den >> 1n)) / den : (prod - (den >> 1n)) / den;
      }
    }
    const { value, ambiguous } = expFixedToDecimal(yFixed, scaleBits, digits);
    if (!ambiguous || guard >= 86) return value;
  }
  return ONE;
}

/** Exact `a^n` for non-negative integer `n`. */
function powIntExact(a: Big, n: number): Big {
  if (n === 0) return ONE;
  if (n === 1) return a;
  let base = a.coeff;
  let result = 1n;
  let k = n;
  while (k > 0) {
    if ((k & 1) === 1) result *= base;
    k >>>= 1;
    if (k > 0) base *= base;
  }
  return normalize(result, a.exp * n);
}

/** Parity of an integer `BigDecimal` (true if odd). */
function isOddInteger(b: Big): boolean {
  if (b.exp > 0) return false;
  return (b.coeff & 1n) === 1n;
}

export type Outcome =
  | { kind: 'value'; value: Big; exact: boolean; precision: number }
  | { kind: 'divmod'; quotient: Big; remainder: Big };

export function compute(operation: Operation, a: Big, b: Big, precision: number): Outcome {
  const digits = Math.min(MAX_PRECISION, Math.max(1, Math.floor(precision)));
  const exactly = (value: Big): Outcome => ({
    kind: 'value',
    value,
    exact: true,
    precision: digits,
  });
  switch (operation) {
    case 'add':
      return exactly(a.plus(b));
    case 'subtract':
      return exactly(a.minus(b));
    case 'multiply':
      return exactly(a.times(b));
    case 'divide': {
      if (b.isZero()) throw new ToolError(s.divideByZero);
      const { value, exact } = divideRounded(a, b, digits);
      return { kind: 'value', value, exact, precision: digits };
    }
    case 'divmod': {
      if (b.isZero()) throw new ToolError(s.divideByZero);
      const { quotient, remainder } = divmodExact(a, b);
      return { kind: 'divmod', quotient, remainder };
    }
    case 'sqrt': {
      if (a.isNegative() && !a.isZero()) {
        throw new ToolError(s.negativeRoot, { detail: s.negativeRootDetail });
      }
      const root = sqrtRounded(a, digits);
      return { kind: 'value', value: root.value, exact: root.exact, precision: digits };
    }
    case 'power':
      return power(a, b, digits);
  }
}

function power(a: Big, b: Big, digits: number): Outcome {
  if (b.isZero()) return { kind: 'value', value: ONE, exact: true, precision: digits };
  if (a.isZero()) {
    if (b.isNegative()) throw new ToolError(s.zeroToNegative);
    return { kind: 'value', value: ZERO, exact: true, precision: digits };
  }
  const whole = b.isInteger();
  if (a.isNegative() && !whole) throw new ToolError(s.negativeFractionalPower);
  const absA = a.abs();
  if (absA.eq(ONE)) {
    const value = a.isNegative() && isOddInteger(b) ? ONE.neg() : ONE;
    return { kind: 'value', value, exact: whole && b.isPositive(), precision: digits };
  }
  const magnitude = powerMagnitude(a, b);
  if (!Number.isFinite(magnitude) || Math.abs(magnitude) > MAX_RESULT_DIGITS) {
    throw new ToolError(s.resultTooLarge(MAX_RESULT_DIGITS), { detail: s.resultTooLargeDetail });
  }
  if (whole && b.isPositive()) {
    const expNum = b.toNumber();
    // Every digit of a^b: the integer digits plus b times a's decimal places.
    const places = a.decimalPlaces();
    const length = Math.max(0, Math.floor(magnitude) + 1) + (places === 0 ? 0 : places * expNum);
    if (!Number.isFinite(length) || length > MAX_RESULT_DIGITS) {
      throw new ToolError(s.resultTooLarge(MAX_RESULT_DIGITS), {
        detail: s.resultTooLargeDetail,
      });
    }
    const result = powIntExact(a, expNum);
    const actualLength = (result.e >= 0 ? result.e + 1 : 0) + result.decimalPlaces();
    if (actualLength > MAX_RESULT_DIGITS) {
      throw new ToolError(s.resultTooLarge(MAX_RESULT_DIGITS), {
        detail: s.resultTooLargeDetail,
      });
    }
    return { kind: 'value', value: result, exact: true, precision: digits };
  }
  const negative = a.isNegative() && isOddInteger(b);
  let value: Big;
  // Negative integer power with modest exact denominator: compute 1 / a^|b| directly for exact rounding.
  if (whole && b.isNegative()) {
    const absB = -b.toNumber();
    const denomDigits = Math.abs(magnitude) + a.decimalPlaces() * absB;
    if (Number.isFinite(absB) && absB <= 1000 && denomDigits <= 2000) {
      value = divideRounded(ONE, powIntExact(absA, absB), digits).value;
    } else {
      value = powApprox(absA, b, digits);
    }
  } else {
    value = powApprox(absA, b, digits);
  }
  if (negative) value = value.neg();
  if (Math.abs(value.e) > MAX_RESULT_DIGITS) {
    throw new ToolError(s.resultTooLarge(MAX_RESULT_DIGITS), { detail: s.resultTooLargeDetail });
  }
  return { kind: 'value', value, exact: false, precision: digits };
}

/** "1.2345678901 × 10⁵⁷", or the plain number when it is short. */
export function scientific(value: Big, significant = 10): string {
  if (value.isZero()) return '0';
  const rounded = value.toSignificantDigits(significant);
  const plain = rounded.toFixed();
  if (Math.abs(value.e) < 12 && plain.replace(/[-.]/g, '').length <= 16) return plain;
  const [mantissa = '0', exponent = '0'] = rounded.toExponential().split('e');
  return timesTenTo(mantissa, Number(exponent));
}

function describe(value: Big): ReadoutSection {
  const plain = value.toFixed();
  const [whole = '', fraction = ''] = plain.replace(/^-/, '').split('.');
  return {
    kind: 'rows',
    rows: [
      { label: s.significant, value: String(value.isZero() ? 1 : value.sd()) },
      { label: s.digits, value: String(whole.length) },
      { label: s.decimals, value: String(fraction.length) },
      { label: s.eNotation, value: value.toExponential(), mono: true, copy: true },
    ],
  };
}

export function calculate(inputs: Inputs): Readout {
  const a = parseBig(inputs.a, s.a);
  const b = inputs.operation === 'sqrt' ? ZERO : parseBig(inputs.b, s.b);
  const outcome = compute(inputs.operation, a, b, inputs.precision);
  if (outcome.kind === 'divmod') {
    return {
      summary: {
        tone: 'ok',
        text: s.summaryDivmod(scientific(outcome.quotient), scientific(outcome.remainder)),
      },
      sections: [
        { kind: 'code', title: s.quotient, text: outcome.quotient.toFixed(), wrap: true },
        { kind: 'code', title: s.remainder, text: outcome.remainder.toFixed(), wrap: true },
        { kind: 'note', tone: 'ok', text: s.check },
      ],
    };
  }
  const { value, exact, precision } = outcome;
  const shortForm = scientific(value);
  return {
    summary: {
      tone: 'ok',
      text: exact ? s.summaryExact(shortForm) : s.summaryRounded(shortForm, precision),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.scientific, value: shortForm },
          { label: s.accuracy, value: exact ? s.exact : s.rounded(precision) },
        ],
      },
      { kind: 'code', title: s.resultValue, text: value.toFixed(), wrap: true },
      describe(value),
    ],
  };
}
