/**
 * Descriptive statistics for a list of numbers: centre, spread, quantiles, outliers and
 * percentile ranks.
 *
 * Shared by the statistics, standard deviation and percentile calculators. Sums are compensated
 * and the variance is computed in two passes, so large offsets (timestamps, prices in the
 * millions) do not wipe out the spread. Quantile methods are named after the spreadsheet
 * functions people check them against.
 */
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

/** The most values one calculation takes; past this a form becomes sluggish to type in. */
export const MAX_VALUES = 100_000;

/**
 * `inclusive` is linear interpolation between closest ranks (Excel PERCENTILE.INC, R type 7, the
 * default in most software). `exclusive` is Excel PERCENTILE.EXC (R type 6), which has no value
 * for percentiles too close to 0 or 100. `nearest` is the nearest-rank method: always one of the
 * data values.
 */
export type QuantileMethod = 'inclusive' | 'exclusive' | 'nearest';

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * Reads numbers separated by spaces, commas, semicolons or line breaks. A Unicode minus sign is
 * read as a minus. Throws for the first token that is not a number, naming it.
 */
export function parseNumbers(text: string, max = MAX_VALUES): number[] {
  const tokens = text
    .replaceAll('−', '-')
    .split(/[\s,;]+/)
    .filter((token) => token !== '');
  if (tokens.length > max) throw new ToolError(s.tooMany(formatNumber(max)));
  return tokens.map((token, index) => {
    if (!NUMBER.test(token)) {
      throw new ToolError(s.notANumber(token, index + 1), { detail: s.notANumberDetail });
    }
    const value = Number(token);
    if (!Number.isFinite(value)) throw new ToolError(s.notFinite(token));
    return value;
  });
}

/** Neumaier's compensated sum: exact to the last bit for ordinary data. */
export function sum(values: readonly number[]): number {
  let total = 0;
  let compensation = 0;
  for (const value of values) {
    const next = total + value;
    compensation +=
      Math.abs(total) >= Math.abs(value) ? total - next + value : value - next + total;
    total = next;
  }
  return total + compensation;
}

export function mean(values: readonly number[]): number {
  return values.length === 0 ? Number.NaN : sum(values) / values.length;
}

export type Spread = {
  /** Sum of squared deviations from the mean. */
  sumOfSquares: number;
  populationVariance: number;
  /** NaN with fewer than two values. */
  sampleVariance: number;
  populationSd: number;
  sampleSd: number;
};

export function spread(values: readonly number[]): Spread {
  const n = values.length;
  if (n === 0) {
    return {
      sumOfSquares: Number.NaN,
      populationVariance: Number.NaN,
      sampleVariance: Number.NaN,
      populationSd: Number.NaN,
      sampleSd: Number.NaN,
    };
  }
  const centre = mean(values);
  const deviations = values.map((value) => value - centre);
  // The corrected two-pass formula: subtracting the (tiny) sum of deviations removes the error
  // that rounding the mean introduced.
  const drift = sum(deviations);
  const sumOfSquares = Math.max(0, sum(deviations.map((d) => d * d)) - (drift * drift) / n);
  const populationVariance = sumOfSquares / n;
  const sampleVariance = n > 1 ? sumOfSquares / (n - 1) : Number.NaN;
  return {
    sumOfSquares,
    populationVariance,
    sampleVariance,
    populationSd: Math.sqrt(populationVariance),
    sampleSd: Math.sqrt(sampleVariance),
  };
}

export function sortNumbers(values: readonly number[]): number[] {
  // A typed array sorts numerically; -0 is folded into 0 so it never prints as "-0".
  return Array.from(Float64Array.from(values).sort(), (value) => (value === 0 ? 0 : value));
}

/** Snaps a position that is a whole number but for float noise (0.07 × 100 = 7.000000000000001). */
function snap(position: number): number {
  const whole = Math.round(position);
  return Math.abs(position - whole) < 1e-9 ? whole : position;
}

/**
 * The value at `percent` (0 to 100) of an ascending list. Null when the method has no value there
 * (the exclusive method near the ends, or an empty list).
 */
export function quantile(
  sorted: readonly number[],
  percent: number,
  method: QuantileMethod = 'inclusive',
): number | null {
  if (!(percent >= 0 && percent <= 100)) throw new ToolError(s.percentileRange);
  const n = sorted.length;
  if (n === 0) return null;
  if (method === 'nearest') {
    const rank = Math.max(1, Math.ceil(snap((percent * n) / 100)));
    return sorted[rank - 1] ?? null;
  }
  // A 1-based position between ranks.
  const position =
    method === 'inclusive' ? snap((percent * (n - 1)) / 100) + 1 : snap((percent * (n + 1)) / 100);
  if (position < 1 || position > n) return null;
  const lower = Math.floor(position);
  const low = sorted[lower - 1];
  if (low === undefined) return null;
  const fraction = position - lower;
  if (fraction === 0) return low;
  const high = sorted[lower] ?? low;
  return low + fraction * (high - low);
}

export type Modes = {
  /** Every value that occurs most often; empty when no value occurs more than once. */
  values: number[];
  /** How often each of them occurs. */
  count: number;
};

export function modes(sorted: readonly number[]): Modes {
  let best = 1;
  let found: number[] = [];
  let index = 0;
  while (index < sorted.length) {
    const value = sorted[index] as number;
    let end = index + 1;
    while (end < sorted.length && sorted[end] === value) end += 1;
    const run = end - index;
    if (run > best) {
      best = run;
      found = [value];
    } else if (run === best && run > 1) found.push(value);
    index = end;
  }
  return { values: found, count: found.length > 0 ? best : 1 };
}

export type Summary = Spread & {
  count: number;
  sum: number;
  mean: number;
  median: number;
  modes: Modes;
  min: number;
  max: number;
  range: number;
  q1: number | null;
  q3: number | null;
  iqr: number | null;
  /** Tukey's fences: 1.5 interquartile ranges beyond the quartiles. */
  lowerFence: number | null;
  upperFence: number | null;
  /** Values outside the fences, ascending. */
  outliers: number[];
  sorted: number[];
};

export function summarize(
  values: readonly number[],
  method: QuantileMethod = 'inclusive',
): Summary {
  const sorted = sortNumbers(values);
  const n = sorted.length;
  const q1 = quantile(sorted, 25, method);
  const q3 = quantile(sorted, 75, method);
  const iqr = q1 !== null && q3 !== null ? q3 - q1 : null;
  const lowerFence = iqr !== null && q1 !== null ? q1 - 1.5 * iqr : null;
  const upperFence = iqr !== null && q3 !== null ? q3 + 1.5 * iqr : null;
  const min = n > 0 ? (sorted[0] as number) : Number.NaN;
  const max = n > 0 ? (sorted[n - 1] as number) : Number.NaN;
  return {
    ...spread(values),
    count: n,
    sum: sum(values),
    mean: mean(values),
    median: quantile(sorted, 50, 'inclusive') ?? Number.NaN,
    modes: modes(sorted),
    min,
    max,
    range: max - min,
    q1,
    q3,
    iqr,
    lowerFence,
    upperFence,
    outliers:
      lowerFence === null || upperFence === null
        ? []
        : sorted.filter((value) => value < lowerFence || value > upperFence),
    sorted,
  };
}

export type Rank = {
  below: number;
  equal: number;
  above: number;
  /** Share strictly below, as a percentage. */
  percentBelow: number;
  /** Share at or below, as a percentage. */
  percentAtOrBelow: number;
  /** Below plus half of the ties: the usual definition of a percentile rank. */
  rank: number;
};

export function percentileRank(sorted: readonly number[], value: number): Rank {
  let below = 0;
  let equal = 0;
  for (const item of sorted) {
    if (item < value) below += 1;
    else if (item === value) equal += 1;
  }
  const n = sorted.length;
  const share = (count: number) => (n === 0 ? Number.NaN : (count / n) * 100);
  return {
    below,
    equal,
    above: n - below - equal,
    percentBelow: share(below),
    percentAtOrBelow: share(below + equal),
    rank: share(below + equal / 2),
  };
}

/**
 * A figure for display: twelve significant digits at most, so float noise such as
 * 0.30000000000000004 reads 0.3, with grouping, and in scientific notation when very large or
 * very small.
 */
export function formatStat(value: number): string {
  if (!Number.isFinite(value)) return '–';
  const snapped = Number(value.toPrecision(12));
  if (snapped === 0) return '0';
  const magnitude = Math.abs(snapped);
  if (magnitude >= 1e15 || magnitude < 1e-6) {
    return snapped.toExponential().replace(/\.?0+e/, 'e');
  }
  return formatNumber(snapped, 10);
}
