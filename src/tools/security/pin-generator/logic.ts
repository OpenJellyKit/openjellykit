import { secureRandomInt, type RandomInt } from '@/engines/secure-random';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { MAX_LENGTH, MIN_LENGTH } from './limits';
import type { Options } from './options';
import { s } from './strings';

export { MAX_LENGTH, MIN_LENGTH };

export type WeakReason = 'sequence' | 'repeatedBlock' | 'tripleRun';

/**
 * Why a PIN would be easy to guess, or null when it passes:
 * - sequence: every step is +1 or every step is -1, wrapping 9 to 0 (1234, 8901, 6543);
 * - repeatedBlock: a shorter block repeated (1111, 1212, 123123, 2020);
 * - tripleRun: the same digit three or more times in a row (5550, 19997).
 */
export function weakness(pin: string): WeakReason | null {
  const digits = [...pin].map(Number);
  const steps = digits.slice(1).map((digit, index) => (digit - (digits[index] ?? 0) + 10) % 10);
  if (
    steps.length > 0 &&
    (steps.every((step) => step === 1) || steps.every((step) => step === 9))
  ) {
    return 'sequence';
  }
  for (let block = 1; block <= pin.length / 2; block += 1) {
    if (pin.length % block === 0 && pin.slice(block) === pin.slice(0, pin.length - block)) {
      return 'repeatedBlock';
    }
  }
  if (/(\d)\1\1/.test(pin)) return 'tripleRun';
  return null;
}

function drawUnique(length: number, random: RandomInt): string {
  const pool = [...'0123456789'];
  let out = '';
  for (let index = 0; index < length; index += 1) {
    const [digit] = pool.splice(random(pool.length), 1);
    out += digit ?? '';
  }
  return out;
}

function drawAny(length: number, random: RandomInt): string {
  let out = '';
  for (let index = 0; index < length; index += 1) out += String(random(10));
  return out;
}

// Weak PINs are at most about 15% of codes (at 20 digits), so the expected
// number of draws is barely above one; the cap only guards against a broken source.
const MAX_DRAWS = 10_000;

/**
 * A uniformly random PIN of the chosen length. With `avoidWeak`, weak PINs are
 * redrawn rather than patched, so every acceptable PIN stays equally likely.
 */
export function generatePin(options: Options, random: RandomInt = secureRandomInt): string {
  const { length, avoidWeak, unique } = options;
  if (!Number.isInteger(length) || length < MIN_LENGTH || length > MAX_LENGTH) {
    throw new ToolError(s.chooseLength(MIN_LENGTH, MAX_LENGTH));
  }
  if (unique && length > 10) throw new ToolError(s.uniqueTooLong);
  for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
    const pin = unique ? drawUnique(length, random) : drawAny(length, random);
    if (!avoidWeak || weakness(pin) === null) return pin;
  }
  throw new Error('The random source kept producing weak PINs.');
}

/** One sentence on how many codes the PIN was drawn from. */
export function describeSpace(options: Options): string {
  const { length, avoidWeak, unique } = options;
  let count = 1;
  if (unique) {
    for (let index = 0; index < Math.min(length, 10); index += 1) count *= 10 - index;
  } else {
    count = 10 ** length;
  }
  const bits = formatNumber(Math.log2(count), 1);
  return avoidWeak ? s.spaceFiltered(bits) : s.space(formatNumber(count, 0), bits);
}
