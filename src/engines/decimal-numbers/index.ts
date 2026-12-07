/**
 * Decimal-numbers engine: reading numbers as people type them, adding them without the
 * binary noise floating point leaves, and showing results the way they were written.
 *
 * Used by the average and weighted average calculators. Synchronous and dependency-free.
 */

/** Significant digits kept in a result: every decimal with this many digits survives a round trip through a double. */
export const PRECISION = 15;

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * Reads one number as a person wrote it: digits with an optional sign, decimal point and
 * exponent, with the typographic minus sign accepted. Anything else, including Infinity,
 * hex and numbers too large for a double, gives `undefined`.
 */
export function readNumber(token: string): number | undefined {
  const normal = token.replace(/−/g, '-');
  if (!NUMBER.test(normal)) return undefined;
  const value = Number(normal);
  return Number.isFinite(value) ? value : undefined;
}

/** Removes binary floating-point noise: 0.1 + 0.2 -> 0.3. Also turns -0 into 0. */
export function tidy(value: number): number {
  const rounded = Number.isFinite(value) ? Number(value.toPrecision(PRECISION)) : value;
  return rounded === 0 ? 0 : rounded;
}

/** Decimal places in the shortest decimal that reads back as `value`: 0.125 -> 3, 2e-7 -> 7. */
export function decimalPlaces(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const [mantissa = '', exponent = '0'] = value.toExponential().split('e');
  const digits = mantissa.replace(/[-.]/g, '').length;
  return Math.max(0, digits - 1 - Number(exponent));
}

/**
 * Rounds to `places` decimals on the binary value. Sums and differences of decimals have no
 * more places than their inputs, but cancelling values leave noise that is large next to the
 * answer (-1.1 - 2.2 + 3.3 comes out as -4.4e-16); snapping to the inputs' places removes it.
 */
export function snap(value: number, places: number): number {
  // toFixed takes at most 100 places. Anything finer is left as computed.
  if (places > 100 || !Number.isFinite(value)) return value;
  const snapped = Number(value.toFixed(places));
  return snapped === 0 ? 0 : snapped;
}

/** Neumaier's compensated sum: adding many decimals loses far less than a plain loop. */
export function compensatedSum(values: Iterable<number>): number {
  let total = 0;
  let compensation = 0;
  for (const value of values) {
    const next = total + value;
    // Past the largest double nothing can be recovered, and the correction would turn into NaN.
    if (!Number.isFinite(next)) return next;
    compensation +=
      Math.abs(total) >= Math.abs(value) ? total - next + value : value - next + total;
    total = next;
  }
  return total + compensation;
}

/**
 * The sum of decimals as a person would work it out on paper: compensated, then snapped to
 * the most decimal places any input has. Infinity when the total is too large for a double.
 */
export function decimalSum(values: readonly number[]): number {
  const raw = compensatedSum(values);
  let places = 0;
  for (const value of values) places = Math.max(places, decimalPlaces(value));
  return snap(raw, places);
}

/**
 * Rounds half away from zero on the number as written in decimal, so 1.005 rounds to 1.01
 * as a person expects, not to 1.00 as its binary value would.
 */
export function roundTo(value: number, places: number): number {
  if (!Number.isFinite(value)) return value;
  const [mantissa = '0', exponent = '0'] = Math.abs(value).toExponential().split('e');
  const shifted = Number(`${mantissa}e${Number(exponent) + places}`);
  if (shifted >= Number.MAX_SAFE_INTEGER) return value;
  const rounded = Number(`${Math.round(shifted)}e-${places}`);
  return value < 0 && rounded !== 0 ? -rounded : rounded;
}

/** Plain digits read badly outside this band, so 1.5e-10 and 3e+25 are shown in scientific form. */
const SMALLEST_PLAIN = 1e-9;
const LARGEST_PLAIN = 1e21;

/**
 * Shows a number in en-US form with thousands separators. `places` is 'auto' for up to
 * fifteen significant digits, or a count of decimal places to round to and always show.
 */
export function formatDecimal(value: number, places: 'auto' | number = 'auto'): string {
  if (!Number.isFinite(value)) return '–';
  if (places !== 'auto') {
    const rounded = roundTo(value, places);
    if (Math.abs(rounded) >= LARGEST_PLAIN) return rounded.toExponential();
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    }).format(rounded === 0 ? 0 : rounded);
  }
  const tidied = tidy(value);
  const magnitude = Math.abs(tidied);
  if (magnitude !== 0 && (magnitude < SMALLEST_PLAIN || magnitude >= LARGEST_PLAIN)) {
    return tidied.toExponential();
  }
  return new Intl.NumberFormat('en-US', { maximumSignificantDigits: PRECISION }).format(tidied);
}
