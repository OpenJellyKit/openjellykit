import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  MAX_RANDOM_BYTES,
  bytesToHex,
  entropyBits,
  hexToBytes,
  randomBytes,
  randomString,
  secureRandomInt,
} from './index';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('randomBytes', () => {
  it('returns exactly the bytes asked for, including none', () => {
    expect(randomBytes(0)).toHaveLength(0);
    expect(randomBytes(1)).toHaveLength(1);
    expect(randomBytes(32)).toHaveLength(32);
  });

  it('fills more than the 65,536-byte quota of one getRandomValues call', () => {
    const bytes = randomBytes(200_000);
    expect(bytes).toHaveLength(200_000);
    // The last chunk is filled too: 4,000 zero bytes in a row would be a 2^-32000 event.
    expect(bytes.subarray(196_000).some((byte) => byte !== 0)).toBe(true);
  });

  it('refuses more than the maximum, and non-whole counts', () => {
    expect(() => randomBytes(MAX_RANDOM_BYTES + 1)).toThrow(ToolError);
    expect(() => randomBytes(MAX_RANDOM_BYTES + 1)).toThrow(
      'Ask for at most 1048576 random bytes at a time.',
    );
    expect(() => randomBytes(-1)).toThrow(RangeError);
    expect(() => randomBytes(1.5)).toThrow(RangeError);
  });

  it('explains when the browser has no generator', () => {
    vi.stubGlobal('crypto', undefined);
    expect(() => randomBytes(4)).toThrow(
      'This browser has no secure random number generator, so nothing can be generated safely.',
    );
    vi.unstubAllGlobals();
  });
});

describe('secureRandomInt', () => {
  it('stays in range at the boundaries', () => {
    for (let index = 0; index < 200; index += 1) {
      expect(secureRandomInt(1)).toBe(0);
      const value = secureRandomInt(10);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(10);
    }
    expect(secureRandomInt(0x1_0000_0000)).toBeLessThan(0x1_0000_0000);
  });

  it('rejects draws above the largest multiple, so there is no modulo bias', () => {
    // For 10, the limit is 4294967290; 4294967295 must be redrawn, then 7 is accepted.
    const draws = [0xffff_ffff, 4_294_967_290, 7];
    const fake = (array: Uint32Array) => {
      array[0] = draws.shift() ?? 0;
      return array;
    };
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(
      fake as unknown as typeof crypto.getRandomValues,
    );
    expect(secureRandomInt(10)).toBe(7);
    expect(draws).toHaveLength(0);
  });

  it('is roughly uniform', () => {
    const counts = new Array<number>(6).fill(0);
    for (let index = 0; index < 60_000; index += 1) {
      const value = secureRandomInt(6);
      counts[value] = (counts[value] ?? 0) + 1;
    }
    for (const count of counts) expect(Math.abs(count - 10_000)).toBeLessThan(600);
  });

  it('refuses impossible ranges', () => {
    expect(() => secureRandomInt(0)).toThrow(RangeError);
    expect(() => secureRandomInt(2.5)).toThrow(RangeError);
    expect(() => secureRandomInt(0x1_0000_0001)).toThrow(RangeError);
  });
});

describe('randomString', () => {
  it('picks from the alphabet with the injected source', () => {
    let next = 0;
    const counting = (max: number) => next++ % max;
    expect(randomString(['a', 'b', 'c'], 7, counting)).toBe('abcabca');
  });

  it('keeps multi-unit symbols whole', () => {
    const value = randomString(['👍🏽', 'é', '日'], 50);
    expect(value.replace(/👍🏽|é|日/gu, '')).toBe('');
  });

  it('returns the empty string for length zero and refuses an empty alphabet', () => {
    expect(randomString(['x'], 0)).toBe('');
    expect(() => randomString([], 3)).toThrow(RangeError);
    expect(() => randomString(['a'], -1)).toThrow(RangeError);
  });
});

describe('entropyBits', () => {
  it('is length × log2(size)', () => {
    expect(entropyBits(16, 32)).toBe(128);
    expect(entropyBits(10, 6)).toBeCloseTo(19.93, 2);
    expect(entropyBits(1, 100)).toBe(0);
  });
});

describe('hex', () => {
  it('agrees with a second implementation', () => {
    const bytes = new Uint8Array(513).map((_, index) => (index * 151 + 7) % 256);
    expect(bytesToHex(bytes)).toBe(Buffer.from(bytes).toString('hex'));
    expect(bytesToHex(bytes, true)).toBe(Buffer.from(bytes).toString('hex').toUpperCase());
    expect([...hexToBytes(bytesToHex(bytes))]).toEqual([...bytes]);
  });

  it('handles the empty case and whitespace', () => {
    expect(bytesToHex(new Uint8Array())).toBe('');
    expect([...hexToBytes(' 00 ff\nA0 ')]).toEqual([0, 255, 160]);
  });

  it('refuses odd lengths and non-hex characters', () => {
    expect(() => hexToBytes('abc')).toThrow('That is not hexadecimal text.');
    expect(() => hexToBytes('zz')).toThrow(ToolError);
  });
});
