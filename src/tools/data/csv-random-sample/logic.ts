import { findColumn, readGrid, writeGrid } from '@/engines/csv-grid';
import { groupRows } from '@/engines/csv-key';
import { sample, secureRandomBelow, shuffle, type RandomBelow } from '@/engines/random-draw';
import { ToolError } from '@/lib/errors';
import type { SampleOptions } from './options';
import { s } from './strings';

export type { SampleOptions };

export type SampleResult = { output: string; summary: string; complete: boolean };

const TWO_32 = 0x1_0000_0000;

/** FNV-1a over the UTF-16 code units: turns a seed of any length into 32 bits. */
function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * A repeatable source of uniform integers for a seed. Reproducible, not secret: it serves samples
 * that someone must be able to draw again, such as an audit. Values that would favour small
 * results are discarded and drawn again, as in the secure generator.
 */
export function seededRandom(seed: string): RandomBelow {
  let state = hashSeed(seed);
  const next = () => {
    state = (state + 0x9e3779b9) | 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  return (maxExclusive) => {
    if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > TWO_32) {
      throw new RangeError('maxExclusive must be an integer from 1 to 2^32');
    }
    const limit = TWO_32 - (TWO_32 % maxExclusive);
    let value = next();
    while (value >= limit) value = next();
    return value % maxExclusive;
  };
}

/**
 * Splits `total` across groups in proportion to their sizes, by largest remainder: each group gets
 * the whole part of its share, and the rows left over go to the largest fractions, earlier groups
 * first on a tie. The result always sums to `total`, and no group gets more than it has.
 */
export function allocate(sizes: readonly number[], total: number): number[] {
  const all = sizes.reduce((sum, size) => sum + size, 0);
  if (all === 0) return sizes.map(() => 0);
  const shares = sizes.map((size) => (size * total) / all);
  const quotas = shares.map(Math.floor);
  let left = total - quotas.reduce((sum, quota) => sum + quota, 0);
  const order = shares
    .map((share, index) => ({ index, fraction: share - Math.floor(share) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    if ((quotas[index] ?? 0) < (sizes[index] ?? 0)) {
      quotas[index] = (quotas[index] ?? 0) + 1;
      left -= 1;
    }
  }
  return quotas;
}

/** How many rows to draw from a table of `rows`. */
export function sampleSize(options: SampleOptions, rows: number): number {
  if (options.mode === 'percent') {
    const percent = Math.min(100, Math.max(0, options.percent));
    return Math.min(rows, Math.round((rows * percent) / 100));
  }
  return Math.min(rows, Math.max(0, Math.floor(options.count)));
}

export async function sampleCsv(
  csv: string,
  options: SampleOptions,
  random: RandomBelow = options.seed ? seededRandom(options.seed) : secureRandomBelow,
): Promise<SampleResult> {
  const grid = await readGrid(csv, { delimiter: options.delimiter, header: options.header });
  if (grid.rows.length === 0) throw new ToolError(s.noRows);
  const total = grid.rows.length;
  const size = sampleSize(options, total);
  const indexes = grid.rows.map((_, index) => index);

  let chosen: number[];
  let groups = 0;
  if (options.stratify.trim()) {
    const column = findColumn(options.stratify, grid.headers);
    const strata = [
      ...groupRows(grid.rows, [column], { caseSensitive: true, trim: true }).values(),
    ];
    groups = strata.length;
    const quotas = allocate(
      strata.map((rows) => rows.length),
      size,
    );
    chosen = strata.flatMap((rows, index) => sample(rows, quotas[index] ?? 0, random));
  } else {
    chosen = sample(indexes, size, random);
  }
  chosen = options.keepOrder ? chosen.sort((a, b) => a - b) : shuffle(chosen, random);

  const asked = options.mode === 'count' ? Math.floor(options.count) : size;
  const complete = options.mode === 'count' && asked > total;
  const sentences = [complete ? s.allRows(asked, total) : s.sampled(chosen.length, total)];
  if (groups > 0) sentences.push(s.strata(groups));
  return {
    output: await writeGrid(
      grid.original,
      chosen.map((index) => grid.rows[index] ?? []),
      grid.delimiter,
    ),
    summary: sentences.join(' '),
    complete,
  };
}
