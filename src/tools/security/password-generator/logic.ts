import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type PasswordOptions = {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
};

export const CHARACTER_SETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/',
} as const;

const AMBIGUOUS = new Set('Il1O0o');

export const MIN_LENGTH = 4;
export const MAX_LENGTH = 128;

/** A function returning a uniformly random integer in [0, maxExclusive). */
export type RandomInt = (maxExclusive: number) => number;

/**
 * Uniform random integers from the cryptographic generator. Values that would
 * bias the result (the top of the 32-bit range that does not divide evenly)
 * are discarded and redrawn.
 */
export const secureRandomInt: RandomInt = (maxExclusive) => {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x1_0000_0000) {
    throw new RangeError('maxExclusive must be an integer from 1 to 2^32');
  }
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0] ?? 0;
    if (value < limit) return value % maxExclusive;
  }
};

/** The character pool for each selected type, after removing look-alikes. */
export function buildPools(options: PasswordOptions): string[] {
  const pools: string[] = [];
  for (const key of ['lowercase', 'uppercase', 'digits', 'symbols'] as const) {
    if (!options[key]) continue;
    const pool = options.excludeAmbiguous
      ? [...CHARACTER_SETS[key]].filter((char) => !AMBIGUOUS.has(char)).join('')
      : CHARACTER_SETS[key];
    if (pool) pools.push(pool);
  }
  return pools;
}

export function generatePassword(
  options: PasswordOptions,
  random: RandomInt = secureRandomInt,
): string {
  const pools = buildPools(options);
  if (pools.length === 0) throw new ToolError(s.turnOnAtLeast);
  const length = Math.round(options.length);
  if (!(length >= MIN_LENGTH && length <= MAX_LENGTH)) {
    throw new ToolError(s.chooseALengthBetweenAnd(MIN_LENGTH, MAX_LENGTH));
  }

  const all = pools.join('');
  const chars: string[] = [];
  // One from each selected type first, so every type is represented...
  for (const pool of pools) chars.push(pool[random(pool.length)] as string);
  while (chars.length < length) chars.push(all[random(all.length)] as string);
  // ...then a Fisher-Yates shuffle so those guaranteed characters are not at the front.
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swap = random(index + 1);
    [chars[index], chars[swap]] = [chars[swap] as string, chars[index] as string];
  }
  return chars.join('');
}

/** Mean of log2(1 + successes) over `draws` tries that each succeed with probability `chance`. */
function meanLog2OfOnePlus(draws: number, chance: number): number {
  let mean = 0;
  let ways = 1;
  for (let successes = 0; successes <= draws; successes += 1) {
    const probability = ways * chance ** successes * (1 - chance) ** (draws - successes);
    mean += probability * Math.log2(successes + 1);
    ways = (ways * (draws - successes)) / (successes + 1);
  }
  return mean;
}

/**
 * Entropy, in bits, of the passwords `generatePassword` makes from pools of
 * these sizes: one character from each pool, the rest from all of them, then
 * a shuffle.
 *
 * That is less than length × log2(all characters), most of all for short
 * passwords, because the guaranteed characters rule out every password that
 * lacks a type and make the rest unequally likely. With k pools of sizes p,
 * N characters in all and length L, a password holding n characters of each
 * type comes out with probability
 *
 *   Π(n / p) × (L − k)! / L! × N^−(L − k)
 *
 * and the entropy is the mean of −log2 of that. Each n is 1 plus a binomial
 * count of the L − k free characters that landed in its pool, so the mean
 * needs one short sum per pool, not a sum over every password.
 */
export function generatedEntropyBits(poolSizes: readonly number[], length: number): number {
  const all = poolSizes.reduce((sum, size) => sum + size, 0);
  if (all === 0) return 0;
  const free = Math.max(0, length - poolSizes.length);
  let bits = free * Math.log2(all);
  for (let slot = free + 1; slot <= free + poolSizes.length; slot += 1) bits += Math.log2(slot);
  for (const size of poolSizes) bits += Math.log2(size) - meanLog2OfOnePlus(free, size / all);
  return bits;
}

/** Entropy of the passwords these options generate, in bits. */
export function entropyBits(options: PasswordOptions): number {
  const sizes = buildPools(options).map((pool) => pool.length);
  return generatedEntropyBits(sizes, Math.round(options.length));
}

export type Strength = { label: string; tone: 'danger' | 'warn' | 'ok'; level: 1 | 2 | 3 | 4 };

export function strengthOf(bits: number): Strength {
  if (bits < 40) return { label: s.weak, tone: 'danger', level: 1 };
  if (bits < 64) return { label: s.fair, tone: 'warn', level: 2 };
  if (bits < 100) return { label: s.strong, tone: 'ok', level: 3 };
  return { label: s.veryStrong, tone: 'ok', level: 4 };
}
