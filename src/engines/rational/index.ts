/**
 * Rational engine: exact fractions on BigInt.
 *
 * Every value is kept as a reduced numerator over a positive denominator, so
 * 1/3 + 1/6 is exactly 1/2 and 0.1 + 0.2 is exactly 3/10. Parses what people
 * type (whole numbers, decimals, fractions, mixed numbers), and expands a
 * fraction to decimals with its repeating block found. Used by the fraction
 * and proportion calculators.
 */
import { abs, gcd } from '@/engines/integer-math';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Rational = { readonly num: bigint; readonly den: bigint };

/** num/den reduced to lowest terms with a positive denominator. */
export function rational(num: bigint, den = 1n): Rational {
  if (den === 0n) throw new ToolError(s.zeroDenominator);
  const divisor = gcd(num, den) || 1n;
  const sign = den < 0n ? -1n : 1n;
  return { num: (sign * num) / divisor, den: (sign * den) / divisor };
}

export function add(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function subtract(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function multiply(a: Rational, b: Rational): Rational {
  return rational(a.num * b.num, a.den * b.den);
}

export function divide(a: Rational, b: Rational): Rational {
  if (b.num === 0n) throw new ToolError(s.divideByZero);
  return rational(a.num * b.den, a.den * b.num);
}

export function isInteger(r: Rational): boolean {
  return r.den === 1n;
}

export function compare(a: Rational, b: Rational): -1 | 0 | 1 {
  const left = a.num * b.den;
  const right = b.num * a.den;
  return left < right ? -1 : left > right ? 1 : 0;
}

/** "-3/4", or "5" for a whole number. */
export function formatFraction(r: Rational): string {
  return r.den === 1n ? r.num.toString() : `${r.num}/${r.den}`;
}

export type Mixed = { negative: boolean; whole: bigint; num: bigint; den: bigint };

/** -7/4 is -(1 + 3/4): the sign applies to the whole mixed number. */
export function toMixed(r: Rational): Mixed {
  const n = abs(r.num);
  return { negative: r.num < 0n, whole: n / r.den, num: n % r.den, den: r.den };
}

export type DecimalExpansion = {
  negative: boolean;
  whole: bigint;
  /** Digits after the point before any repeating block. */
  fixed: string;
  /** The block that repeats forever, or '' when the expansion ends. */
  repeating: string;
  /** True when the expansion was cut short before it ended or repeated. */
  truncated: boolean;
};

/**
 * Long division of |num| by den, at most `maxDigits` digits after the point.
 * A repeating block is found by remembering where each remainder first
 * appeared; it is reported only when the whole block fits.
 */
export function decimalExpansion(r: Rational, maxDigits = 60): DecimalExpansion {
  const n = abs(r.num);
  const whole = n / r.den;
  let remainder = n % r.den;
  const seen = new Map<bigint, number>();
  let digits = '';
  while (remainder !== 0n && digits.length < maxDigits) {
    const at = seen.get(remainder);
    if (at !== undefined) {
      return {
        negative: r.num < 0n,
        whole,
        fixed: digits.slice(0, at),
        repeating: digits.slice(at),
        truncated: false,
      };
    }
    seen.set(remainder, digits.length);
    remainder *= 10n;
    digits += (remainder / r.den).toString();
    remainder %= r.den;
  }
  const repeatsNow = remainder !== 0n && seen.has(remainder);
  if (repeatsNow) {
    const at = seen.get(remainder) as number;
    return {
      negative: r.num < 0n,
      whole,
      fixed: digits.slice(0, at),
      repeating: digits.slice(at),
      truncated: false,
    };
  }
  return { negative: r.num < 0n, whole, fixed: digits, repeating: '', truncated: remainder !== 0n };
}

/**
 * The value rounded half away from zero to `places` decimal places, as a plain
 * decimal string with trailing zeros removed: 2/3 at 4 places is "0.6667".
 */
export function toDecimalString(r: Rational, places = 12): string {
  const scale = 10n ** BigInt(places);
  const n = abs(r.num) * scale;
  let q = n / r.den;
  if ((n % r.den) * 2n >= r.den) q++;
  const digits = q.toString().padStart(places + 1, '0');
  const whole = digits.slice(0, digits.length - places);
  const fraction = digits.slice(digits.length - places).replace(/0+$/, '');
  const sign = r.num < 0n && q !== 0n ? '-' : '';
  return fraction ? `${sign}${whole}.${fraction}` : `${sign}${whole}`;
}

const MAX_EXPONENT = 400;
const DECIMAL = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:e([+-]?\d+))?$/i;
const MIXED = /^([+-]?)(\d+) (\d+) ?\/ ?(\d+)$/;
const FRACTION = /^([^/]+?) ?\/ ?([^/]+)$/;

function parseDecimal(text: string): Rational | null {
  const match = DECIMAL.exec(text);
  if (!match) return null;
  const [, sign = '', body = '', exponentText = '0'] = match;
  const [intPart = '', fracPart = ''] = body.split('.');
  const exponent = Number(exponentText) - fracPart.length;
  if (Math.abs(Number(exponentText)) > MAX_EXPONENT) throw new ToolError(s.exponentTooLarge);
  const mantissa = BigInt(`${sign}${intPart}${fracPart}` || '0');
  return exponent >= 0
    ? rational(mantissa * 10n ** BigInt(exponent))
    : rational(mantissa, 10n ** BigInt(-exponent));
}

/**
 * Reads a whole number, decimal (with optional exponent), fraction of two such
 * numbers, or mixed number ("1 1/2", "-2 3/4"). The minus sign (−) and the
 * fraction slash (⁄) are accepted as well as their ASCII forms.
 */
export function parseRational(text: string, maxLength = 200): Rational {
  const normal = text.trim().replace(/[−‒–]/g, '-').replace(/[⁄∕]/g, '/').replace(/\s+/g, ' ');
  if (normal === '') throw new ToolError(s.empty);
  if (normal.length > maxLength) throw new ToolError(s.tooLong(maxLength));

  const invalid = () => {
    const shown = normal.length > 40 ? `${normal.slice(0, 40)}…` : normal;
    return new ToolError(s.notANumber(shown), { detail: s.forms });
  };

  const mixed = MIXED.exec(normal);
  if (mixed) {
    const [, sign = '', whole = '0', num = '0', den = '1'] = mixed;
    const magnitude = add(rational(BigInt(whole)), rational(BigInt(num), BigInt(den)));
    return sign === '-' ? rational(-magnitude.num, magnitude.den) : magnitude;
  }
  const decimal = parseDecimal(normal);
  if (decimal) return decimal;
  const fraction = FRACTION.exec(normal);
  if (fraction) {
    const top = parseDecimal(fraction[1] ?? '');
    const bottom = parseDecimal(fraction[2] ?? '');
    if (top && bottom) {
      if (bottom.num === 0n) throw new ToolError(s.zeroDenominator);
      return divide(top, bottom);
    }
  }
  throw invalid();
}

/** The exact value of the shortest decimal that reads back as `value`: 0.1 is 1/10. */
export function fromNumber(value: number): Rational {
  if (!Number.isFinite(value)) throw new ToolError(s.notFinite);
  return parseDecimal(String(value)) ?? rational(0n);
}
