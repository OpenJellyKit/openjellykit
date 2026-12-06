/**
 * Unbiased random choices from the browser's cryptographic generator.
 *
 * Every function takes the source of randomness as its last argument, so tests
 * can replace it with a predictable one. The default draws from
 * `crypto.getRandomValues`, never `Math.random`.
 */

/** A uniformly random integer in [0, maxExclusive). */
export type RandomBelow = (maxExclusive: number) => number;

const TWO_32 = 0x1_0000_0000;
/** 2^53: the largest range in which every integer is exactly representable. */
export const MAX_RANGE = 2 ** 53;

function draw32(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] ?? 0;
}

/**
 * Values at the top of the generator's range that do not divide evenly by
 * `maxExclusive` would favour the smallest results, so they are discarded and
 * drawn again. At most half of all draws are discarded, so the loop ends fast.
 */
export const secureRandomBelow: RandomBelow = (maxExclusive) => {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > MAX_RANGE) {
    throw new RangeError('maxExclusive must be an integer from 1 to 2^53');
  }
  if (maxExclusive <= TWO_32) {
    const limit = Math.floor(TWO_32 / maxExclusive) * maxExclusive;
    for (;;) {
      const value = draw32();
      if (value < limit) return value % maxExclusive;
    }
  }
  // 53 random bits from two draws: 21 high bits and 32 low bits.
  const limit = Math.floor(MAX_RANGE / maxExclusive) * maxExclusive;
  for (;;) {
    const value = (draw32() & 0x1f_ffff) * TWO_32 + draw32();
    if (value < limit) return value % maxExclusive;
  }
};

/** A uniformly random integer from `min` to `max`, both included. */
export function randomIntBetween(
  min: number,
  max: number,
  random: RandomBelow = secureRandomBelow,
): number {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min) {
    throw new RangeError('min and max must be safe integers with min <= max');
  }
  const span = max - min + 1;
  if (span > MAX_RANGE) throw new RangeError('the range is wider than 2^53');
  return min + random(span);
}

/** A uniformly random number in [0, 1) with 53 bits of precision. */
export function randomUnit(random: RandomBelow = secureRandomBelow): number {
  return random(MAX_RANGE) / MAX_RANGE;
}

/** A new array with the items in a uniformly random order (Fisher–Yates). */
export function shuffle<T>(items: readonly T[], random: RandomBelow = secureRandomBelow): T[] {
  return sample(items, items.length, random);
}

/**
 * `count` items drawn without replacement, in the order drawn. Every subset
 * and every order is equally likely. Only the first `count` steps of a
 * Fisher–Yates shuffle run, so drawing 3 from 100,000 is cheap.
 */
export function sample<T>(
  items: readonly T[],
  count: number,
  random: RandomBelow = secureRandomBelow,
): T[] {
  if (!Number.isInteger(count) || count < 0 || count > items.length) {
    throw new RangeError('count must be an integer from 0 to the number of items');
  }
  const pool = items.slice();
  for (let index = 0; index < count; index++) {
    const pick = index + random(pool.length - index);
    const chosen = pool[pick] as T;
    pool[pick] = pool[index] as T;
    pool[index] = chosen;
  }
  return pool.slice(0, count);
}

/** One item, every item equally likely. */
export function pickOne<T>(items: readonly T[], random: RandomBelow = secureRandomBelow): T {
  if (items.length === 0) throw new RangeError('cannot pick from an empty list');
  return items[random(items.length)] as T;
}
