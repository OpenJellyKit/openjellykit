/**
 * Secure random engine: unbiased random bytes, integers and strings from the
 * browser's cryptographic generator, plus the hex codec the generators share.
 *
 * Used by the PIN, random string and random bytes generators. Randomness is
 * always injectable so tools can be tested deterministically.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** Returns a uniformly random integer in [0, maxExclusive). */
export type RandomInt = (maxExclusive: number) => number;

/** The most bytes one call hands out (1 MiB): far beyond any key, still instant. */
export const MAX_RANDOM_BYTES = 1024 * 1024;

// crypto.getRandomValues refuses to fill more than 65,536 bytes per call.
const QUOTA = 65_536;

function source(): Crypto {
  const candidate = (globalThis as { crypto?: Crypto }).crypto;
  if (!candidate || typeof candidate.getRandomValues !== 'function') {
    throw new ToolError(s.noGenerator);
  }
  return candidate;
}

/** `count` bytes from the cryptographic generator. */
export function randomBytes(count: number): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count must be a whole number');
  if (count > MAX_RANDOM_BYTES) throw new ToolError(s.tooManyBytes(MAX_RANDOM_BYTES));
  const generator = source();
  const bytes = new Uint8Array(count);
  for (let offset = 0; offset < count; offset += QUOTA) {
    generator.getRandomValues(bytes.subarray(offset, Math.min(count, offset + QUOTA)));
  }
  return bytes;
}

/**
 * Uniform integers in [0, maxExclusive). Draws that fall in the top of the
 * 32-bit range, which does not divide evenly by maxExclusive, are discarded
 * and redrawn, so no value is more likely than another (no modulo bias).
 */
export const secureRandomInt: RandomInt = (maxExclusive) => {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x1_0000_0000) {
    throw new RangeError('maxExclusive must be an integer from 1 to 2^32');
  }
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const generator = source();
  const buffer = new Uint32Array(1);
  for (;;) {
    generator.getRandomValues(buffer);
    const value = buffer[0] ?? 0;
    if (value < limit) return value % maxExclusive;
  }
};

/** `length` symbols picked independently and uniformly from `alphabet`. */
export function randomString(
  alphabet: readonly string[],
  length: number,
  random: RandomInt = secureRandomInt,
): string {
  if (alphabet.length === 0) throw new RangeError('alphabet must not be empty');
  if (!Number.isInteger(length) || length < 0) throw new RangeError('length must be whole');
  let out = '';
  for (let index = 0; index < length; index += 1) out += alphabet[random(alphabet.length)] ?? '';
  return out;
}

/** Bits of entropy in `length` independent uniform picks from `size` symbols. */
export function entropyBits(size: number, length: number): number {
  return size <= 1 ? 0 : length * Math.log2(size);
}

const HEX = '0123456789abcdef';

/** Lower-case (or upper-case) hexadecimal, two digits per byte. */
export function bytesToHex(bytes: Uint8Array, upper = false): string {
  let out = '';
  for (const byte of bytes) out += (HEX[byte >> 4] ?? '') + (HEX[byte & 15] ?? '');
  return upper ? out.toUpperCase() : out;
}

/** Reads hexadecimal text of even length, ignoring whitespace and case. */
export function hexToBytes(text: string): Uint8Array<ArrayBuffer> {
  const compact = text.replace(/\s+/g, '');
  if (compact.length % 2 !== 0 || /[^0-9a-f]/i.test(compact)) throw new ToolError(s.notHex);
  const bytes = new Uint8Array(compact.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(compact.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}
