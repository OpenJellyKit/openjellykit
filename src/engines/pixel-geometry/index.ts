import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** Centimetres in one inch, exactly, by the 1959 international definition. */
export const CM_PER_INCH = 2.54;

/** Most decimal places a size may carry before it is turned into a whole-number ratio. */
const MAX_DECIMALS = 6;

function assertPositive(...values: number[]): void {
  for (const value of values) {
    if (!Number.isFinite(value) || value <= 0) throw new ToolError(s.notPositive);
  }
}

/** Greatest common divisor of two non-negative whole numbers (Euclid). */
export function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) [x, y] = [y, x % y];
  return x;
}

/** How many decimal places a number is written with, as JavaScript prints it. */
function decimalsOf(value: number): number {
  const text = String(value);
  const exponent = text.match(/e([+-]\d+)$/);
  if (exponent) {
    const mantissa = text.slice(0, exponent.index);
    const fraction = mantissa.split('.')[1]?.length ?? 0;
    return Math.max(0, fraction - Number(exponent[1]));
  }
  return text.split('.')[1]?.length ?? 0;
}

export type Ratio = { a: number; b: number };

/**
 * The smallest whole-number ratio equal to a : b. Decimals are kept exactly
 * (2.35 : 1 becomes 47 : 20) by scaling both sides to whole numbers first.
 */
export function reduceRatio(a: number, b: number): Ratio {
  assertPositive(a, b);
  const decimals = Math.max(decimalsOf(a), decimalsOf(b));
  if (decimals > MAX_DECIMALS) throw new ToolError(s.tooPrecise);
  const scale = 10 ** decimals;
  const x = Math.round(a * scale);
  const y = Math.round(b * scale);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) throw new ToolError(s.tooLarge);
  const divisor = gcd(x, y);
  return { a: x / divisor, b: y / divisor };
}

/** Ratios people name, longer side first. `label` is how each is usually written. */
const NAMED: readonly { long: number; short: number; label: [string, string] }[] = [
  { long: 1, short: 1, label: ['1', '1'] },
  { long: 5, short: 4, label: ['5', '4'] },
  { long: 4, short: 3, label: ['4', '3'] },
  { long: 3, short: 2, label: ['3', '2'] },
  { long: 16, short: 10, label: ['16', '10'] },
  { long: 5, short: 3, label: ['5', '3'] },
  { long: 16, short: 9, label: ['16', '9'] },
  { long: 1.85, short: 1, label: ['1.85', '1'] },
  { long: 2, short: 1, label: ['2', '1'] },
  { long: 21, short: 9, label: ['21', '9'] },
  { long: 2.39, short: 1, label: ['2.39', '1'] },
  { long: 32, short: 9, label: ['32', '9'] },
];

/** How far, as a fraction, a ratio may be from a named one and still be called by its name. */
export const NAMED_TOLERANCE = 0.015;

export type NamedRatio = {
  /** As written for this orientation: "16:9", or "9:16" for a portrait size. */
  label: string;
  /** True when the size is exactly this ratio. */
  exact: boolean;
  /** Signed difference from the named ratio, as a fraction (0.01 is 1% wider). */
  difference: number;
};

/**
 * The common ratio a : b is, or is close to, in either orientation, or null
 * when none is within `NAMED_TOLERANCE`.
 */
export function nearestNamedRatio(a: number, b: number): NamedRatio | null {
  assertPositive(a, b);
  const portrait = b > a;
  const value = portrait ? b / a : a / b;
  let best: NamedRatio | null = null;
  let bestDistance = Infinity;
  for (const named of NAMED) {
    const target = named.long / named.short;
    const difference = value / target - 1;
    const distance = Math.abs(difference);
    if (distance <= NAMED_TOLERANCE && distance < bestDistance) {
      const [long, short] = named.label;
      best = {
        label: portrait ? `${short}:${long}` : `${long}:${short}`,
        exact: distance < 1e-12,
        difference,
      };
      bestDistance = distance;
    }
  }
  return best;
}

/** The other side of a size with ratio a : b, given one side. */
export function scaleKeepingRatio(
  ratio: Ratio,
  side: 'width' | 'height',
  value: number,
): { width: number; height: number } {
  assertPositive(ratio.a, ratio.b, value);
  return side === 'width'
    ? { width: value, height: (value * ratio.b) / ratio.a }
    : { width: (value * ratio.a) / ratio.b, height: value };
}

/** Pixels per inch along the diagonal of a screen `width` × `height` pixels. */
export function pixelsPerInch(width: number, height: number, diagonalInches: number): number {
  assertPositive(width, height, diagonalInches);
  return Math.hypot(width, height) / diagonalInches;
}

/** The physical width and height, in inches, of a screen with the given diagonal. */
export function screenSize(
  width: number,
  height: number,
  diagonalInches: number,
): { width: number; height: number } {
  assertPositive(width, height, diagonalInches);
  const diagonalPixels = Math.hypot(width, height);
  return {
    width: (diagonalInches * width) / diagonalPixels,
    height: (diagonalInches * height) / diagonalPixels,
  };
}

/** Inches covered by `pixels` printed at `dpi` dots per inch. */
export function printInches(pixels: number, dpi: number): number {
  assertPositive(pixels, dpi);
  return pixels / dpi;
}

/**
 * Whole pixels needed to print `inches` at `dpi`. Rounded up, because a pixel
 * short leaves the print below the resolution asked for. The small allowance
 * keeps 4 × 300 from becoming 1201 through floating-point noise.
 */
export function pixelsForPrint(inches: number, dpi: number): number {
  assertPositive(inches, dpi);
  return Math.ceil(inches * dpi - 1e-9);
}

/** The resolution `pixels` give when stretched over `inches`. */
export function effectiveDpi(pixels: number, inches: number): number {
  assertPositive(pixels, inches);
  return pixels / inches;
}
