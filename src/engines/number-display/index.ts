/**
 * Number-display engine: writing floating-point results the way a calculator
 * should show them.
 *
 * Rounds away binary noise (0.1 + 0.2 shows as 0.3), switches to scientific
 * notation with superscript exponents for very large and very small values,
 * writes magnitudes far beyond the range of a double from their logarithm,
 * and formats complex numbers. Used by the exponent, logarithm, quadratic,
 * scientific, prime and factorial calculators. Output is notation, not
 * language, so it needs no strings table.
 */

import { code } from '@/lib/strings';

const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** 12 → "¹²", -3 → "⁻³". */
export function superscript(n: number | bigint | string): string {
  return String(n)
    .split('')
    .map((ch) => (ch === '-' ? '⁻' : (SUPERSCRIPT_DIGITS[Number(ch)] ?? ch)))
    .join('');
}

/** Significant digits shown by default: all a double reliably carries, minus noise. */
export const DEFAULT_DIGITS = 15;

/** Rounds to `digits` significant digits, removing floating-point noise. */
export function tidy(value: number, digits = DEFAULT_DIGITS): number {
  if (!Number.isFinite(value)) return value;
  if (value === 0) return 0;
  const rounded = Number(value.toPrecision(digits));
  return Number.isFinite(rounded) ? rounded : value;
}

/** Plain notation is used between these magnitudes; scientific outside them. */
const PLAIN_MIN = 1e-6;
const PLAIN_MAX = 1e15;

function trimMantissa(text: string): string {
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}

/** "1.5 × 10⁻⁹". `mantissa` is already in [1, 10). */
export function timesTenTo(mantissa: string, exponent: number | bigint): string {
  return `${mantissa} × 10${superscript(exponent)}`;
}

/**
 * A finite double as a calculator shows it: rounded to `digits` significant
 * digits, plain between 10⁻⁶ and 10¹⁵, scientific outside. "∞" and "-∞" for
 * infinities, "NaN" for not-a-number.
 */
export function formatReal(value: number, digits = DEFAULT_DIGITS): string {
  if (Number.isNaN(value)) return code`NaN`;
  if (!Number.isFinite(value)) return value > 0 ? '∞' : '-∞';
  const rounded = tidy(value, digits);
  if (rounded === 0) return '0';
  const magnitude = Math.abs(rounded);
  if (magnitude >= PLAIN_MIN && magnitude < PLAIN_MAX) {
    return trimMantissa(
      rounded.toFixed(Math.max(0, digits - 1 - Math.floor(Math.log10(magnitude)))),
    ).replace(/^-0$/, '0');
  }
  // From the value itself: rounding first can carry the largest doubles over to Infinity.
  const [mantissa = '0', exponent = '0'] = value.toExponential(digits - 1).split('e');
  return timesTenTo(trimMantissa(mantissa), Number(exponent));
}

/**
 * A value known only by its base-10 logarithm, for results beyond the range of
 * a double: fromLog10(1000.5) is "3.16227766016838 × 10¹⁰⁰⁰".
 */
export function fromLog10(log10: number, negative = false, digits = DEFAULT_DIGITS): string {
  if (!Number.isFinite(log10)) return log10 > 0 ? (negative ? '-∞' : '∞') : '0';
  let exponent = Math.floor(log10);
  // The integer part of log10 uses up digits of a double that the mantissa then lacks.
  const kept = Math.max(3, Math.min(digits, 14 - Math.ceil(Math.log10(Math.abs(exponent) + 1))));
  let mantissa = tidy(10 ** (log10 - exponent), kept);
  if (mantissa >= 10) {
    mantissa /= 10;
    exponent += 1;
  }
  const sign = negative ? '-' : '';
  if (exponent > -6 && exponent < 15)
    return formatReal((negative ? -1 : 1) * mantissa * 10 ** exponent, digits);
  return `${sign}${timesTenTo(trimMantissa(mantissa.toPrecision(kept)), exponent)}`;
}

/** "3 + 4i", "3 - 4i", "-2i", "5". Each part rounded like formatReal. */
export function formatComplex(re: number, im: number, digits = DEFAULT_DIGITS): string {
  const real = tidy(re, digits);
  const imaginary = tidy(im, digits);
  if (imaginary === 0) return formatReal(real, digits);
  const magnitude = Math.abs(imaginary);
  const imText = magnitude === 1 ? 'i' : `${formatReal(magnitude, digits)}i`;
  if (real === 0) return imaginary < 0 ? `-${imText}` : imText;
  return `${formatReal(real, digits)} ${imaginary < 0 ? '-' : '+'} ${imText}`;
}

/**
 * An exact whole number, given as its digits, in scientific notation rounded
 * half up to `significant` digits: "1.551121004 × 10²⁵". Short numbers stay as they are.
 */
export function scientificFromDigits(digits: string, significant = 10): string {
  if (digits.length <= significant) return digits;
  let head = BigInt(digits.slice(0, significant));
  if ((digits[significant] ?? '0') >= '5') head++;
  let power = digits.length - 1;
  let headDigits = head.toString();
  if (headDigits.length > significant) {
    headDigits = headDigits.slice(0, significant);
    power++;
  }
  const mantissa = `${headDigits[0]}.${headDigits.slice(1)}`.replace(/\.?0+$/, '');
  return timesTenTo(mantissa, power);
}
