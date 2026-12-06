import { describe, expect, it, vi } from 'vitest';
import {
  MAX_RANGE,
  pickOne,
  randomIntBetween,
  randomUnit,
  sample,
  secureRandomBelow,
  shuffle,
  type RandomBelow,
} from './index';

/** Always the smallest result: makes the order of draws visible. */
const zero: RandomBelow = () => 0;
/** Always the largest result. */
const top: RandomBelow = (n) => n - 1;

describe('secureRandomBelow', () => {
  it('stays in range for small, 32-bit and 53-bit ranges', () => {
    for (const n of [1, 2, 3, 6, 7, 1000, 2 ** 32, 2 ** 32 + 1, 10 ** 15, MAX_RANGE]) {
      for (let i = 0; i < 200; i++) {
        const value = secureRandomBelow(n);
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(n);
      }
    }
  });

  it('returns 0 for a range of one', () => {
    expect(secureRandomBelow(1)).toBe(0);
  });

  it('rejects ranges it cannot serve', () => {
    for (const n of [0, -1, 1.5, Number.NaN, Infinity, MAX_RANGE + 2]) {
      expect(() => secureRandomBelow(n)).toThrow(RangeError);
    }
  });

  it('discards the biased top of the 32-bit range', () => {
    // For n = 3, limit = 4294967295 (2^32 - 1 is divisible by 3), so 2^32 - 1 is discarded.
    const values = [0xffff_ffff, 7];
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      (array as Uint32Array)[0] = values.shift() ?? 0;
      return array;
    });
    expect(secureRandomBelow(3)).toBe(1);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('is close to uniform over many draws', () => {
    const counts = [0, 0, 0, 0, 0, 0];
    const draws = 60_000;
    for (let i = 0; i < draws; i++) counts[secureRandomBelow(6)]! += 1;
    // Each face expects 10,000; six standard deviations is about 550.
    for (const count of counts) expect(Math.abs(count - draws / 6)).toBeLessThan(550);
  });
});

describe('randomIntBetween', () => {
  it('covers both ends of the range', () => {
    expect(randomIntBetween(-5, 5, zero)).toBe(-5);
    expect(randomIntBetween(-5, 5, top)).toBe(5);
    expect(randomIntBetween(7, 7, top)).toBe(7);
  });

  it('handles the widest safe range', () => {
    expect(randomIntBetween(0, MAX_RANGE - 1, top)).toBe(MAX_RANGE - 1);
    expect(() => randomIntBetween(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, zero)).toThrow(
      RangeError,
    );
  });

  it('rejects reversed or fractional bounds', () => {
    expect(() => randomIntBetween(5, 1)).toThrow(RangeError);
    expect(() => randomIntBetween(0.5, 1)).toThrow(RangeError);
  });
});

describe('randomUnit', () => {
  it('lies in [0, 1)', () => {
    expect(randomUnit(zero)).toBe(0);
    expect(randomUnit(top)).toBeLessThan(1);
    for (let i = 0; i < 100; i++) {
      const value = randomUnit();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('shuffle and sample', () => {
  it('keeps every item exactly once', () => {
    const items = ['a', 'é', '😀', '中', 'b'];
    const shuffled = shuffle(items);
    expect(shuffled.slice().sort()).toEqual(items.slice().sort());
    expect(items).toEqual(['a', 'é', '😀', '中', 'b']);
  });

  it('follows Fisher–Yates for a known source', () => {
    expect(shuffle([1, 2, 3, 4], zero)).toEqual([1, 2, 3, 4]);
    // top: swap 0<->3, 1<->3, 2<->3.
    expect(shuffle([1, 2, 3, 4], top)).toEqual([4, 1, 2, 3]);
  });

  it('draws without replacement', () => {
    const items = Array.from({ length: 100_000 }, (_, i) => i);
    const picked = sample(items, 50);
    expect(new Set(picked).size).toBe(50);
    expect(sample(items, 0)).toEqual([]);
    expect(sample([], 0)).toEqual([]);
  });

  it('gives every order of three items about equally', () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 12_000; i++) {
      const key = shuffle(['a', 'b', 'c']).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    for (const count of counts.values()) expect(Math.abs(count - 2000)).toBeLessThan(300);
  });

  it('rejects impossible counts', () => {
    expect(() => sample([1, 2], 3)).toThrow(RangeError);
    expect(() => sample([1, 2], -1)).toThrow(RangeError);
    expect(() => pickOne([])).toThrow(RangeError);
    expect(pickOne(['x', 'y'], top)).toBe('y');
  });
});
