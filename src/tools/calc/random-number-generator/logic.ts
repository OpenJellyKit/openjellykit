import { MAX_RANGE, secureRandomBelow, shuffle, type RandomBelow } from '@/engines/random-draw';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export const MAX_COUNT = 10_000;
export const MAX_PLACES = 10;

export type DrawOptions = {
  min: number;
  max: number;
  kind: 'integer' | 'decimal';
  places: number;
  count: number;
  unique: boolean;
  sort: 'none' | 'asc' | 'desc';
  separator: 'newline' | 'comma' | 'space';
};

/** Slack for decimal ends such as 0.7 × 10 = 7.000000000000001. */
const EPSILON = 1e-9;

/**
 * Decimals are drawn as whole numbers of their smallest step (hundredths for
 * two places), so every value that can be written with that many places is
 * equally likely, both ends included, and "no repeats" works exactly as it
 * does for whole numbers.
 */
export function grid(options: Pick<DrawOptions, 'min' | 'max' | 'kind' | 'places'>): {
  low: number;
  high: number;
  scale: number;
} {
  const { min, max } = options;
  if (!Number.isFinite(min) || !Number.isFinite(max)) throw new ToolError(s.enterRange);
  if (min > max) throw new ToolError(s.reversed);
  if (Math.abs(min) > Number.MAX_SAFE_INTEGER || Math.abs(max) > Number.MAX_SAFE_INTEGER) {
    throw new ToolError(s.tooBig);
  }
  const places =
    options.kind === 'decimal' ? Math.min(MAX_PLACES, Math.max(0, Math.trunc(options.places))) : 0;
  const scale = 10 ** places;
  const low = Math.ceil(min * scale - EPSILON);
  const high = Math.floor(max * scale + EPSILON);
  if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || high - low >= MAX_RANGE) {
    throw new ToolError(s.tooWide, { detail: s.tooWideDetail });
  }
  if (low > high) throw new ToolError(s.emptyGrid(places));
  return { low, high, scale };
}

/**
 * `count` distinct integers from [0, n) by Floyd's algorithm: memory grows
 * with the count, not the range, so 5 from a trillion costs nothing.
 */
function distinctBelow(n: number, count: number, random: RandomBelow): number[] {
  const chosen = new Set<number>();
  for (let j = n - count; j < n; j++) {
    const t = random(j + 1);
    chosen.add(chosen.has(t) ? j : t);
  }
  // Floyd's picks a uniform subset, not a uniform order; shuffling fixes the order.
  return shuffle([...chosen], random);
}

export function drawSteps(options: DrawOptions, random: RandomBelow = secureRandomBelow): number[] {
  const { low, high } = grid(options);
  const { count } = options;
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
    throw new ToolError(s.badCount(MAX_COUNT));
  }
  const size = high - low + 1;
  let steps: number[];
  if (options.unique) {
    if (count > size) {
      throw new ToolError(s.notEnough(size.toLocaleString('en-US')), { detail: s.notEnoughDetail });
    }
    steps = distinctBelow(size, count, random).map((offset) => low + offset);
  } else {
    steps = Array.from({ length: count }, () => low + random(size));
  }
  if (options.sort === 'asc') steps.sort((a, b) => a - b);
  if (options.sort === 'desc') steps.sort((a, b) => b - a);
  return steps;
}

export function formatStep(step: number, scale: number): string {
  if (scale === 1) return String(step + 0);
  // Dividing by the scale can round the last digit of a large step, so the
  // decimal point is placed in the step's own digits instead.
  const places = Math.round(Math.log10(scale));
  const digits = String(Math.abs(step)).padStart(places + 1, '0');
  const sign = step < 0 ? '-' : '';
  return `${sign}${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

const SEPARATORS = { newline: '\n', comma: ', ', space: ' ' } as const;

export function drawNumbers(options: DrawOptions, random: RandomBelow = secureRandomBelow): string {
  const { scale } = grid(options);
  return drawSteps(options, random)
    .map((step) => formatStep(step, scale))
    .join(SEPARATORS[options.separator]);
}

/** How many different values the options can produce. */
export function possibleValues(options: DrawOptions): number {
  const { low, high } = grid(options);
  return high - low + 1;
}

/** One line on what was drawn from, or null while the options are not valid. */
export function describeDraw(options: DrawOptions): string | null {
  try {
    return s.summary(options.count, possibleValues(options).toLocaleString('en-US'));
  } catch {
    return null;
  }
}
