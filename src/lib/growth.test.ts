import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from './growth';

let sink = 0;

/** Touches every character once. */
function linear(text: string): number {
  let total = 0;
  for (let index = 0; index < text.length; index += 1) total += text.charCodeAt(index);
  sink ^= total;
  return total;
}

/** Compares every character with every later one: the stand-in for a slow implementation. */
function quadratic(text: string): number {
  let total = 0;
  for (let outer = 0; outer < text.length; outer += 1) {
    for (let inner = outer; inner < text.length; inner += 1) {
      if (text.charCodeAt(outer) === text.charCodeAt(inner)) total += 1;
    }
  }
  sink ^= total;
  return total;
}

const make = (size: number) => 'ab'.repeat(Math.ceil(size / 2)).slice(0, size);

describe('measureGrowth', () => {
  it(
    'passes linear code',
    () => {
      const growth = measureGrowth(make, linear, { start: 1_000, max: 200_000 });
      expect(growth.ok, growth.detail).toBe(true);
      expect(growth.ratio).toBeGreaterThan(1.5);
    },
    GROWTH_TIMEOUT,
  );

  it(
    'passes n log n code',
    () => {
      const growth = measureGrowth(
        (size) => Array.from({ length: size }, (_, index) => (index * 7919) % size),
        (values) => [...values].sort((a, b) => a - b),
        { start: 1_000, max: 100_000 },
      );
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );

  it(
    'fails quadratic code, however fast the machine',
    () => {
      const growth = measureGrowth(make, quadratic, { start: 100, max: 8_000 });
      expect(growth.ok, growth.detail).toBe(false);
      expect(growth.ratio).toBeGreaterThan(160);
    },
    GROWTH_TIMEOUT,
  );

  it(
    'times code too quick to measure in batches',
    () => {
      const growth = measureGrowth(make, linear, { start: 10, max: 10 });
      expect(growth.ok, growth.detail).toBe(true);
      expect(growth.detail).toMatch(/size 10 took .*\(×\d+\), size 160 took .*\(×\d+\)/);
      expect(sink).not.toBeNaN();
    },
    GROWTH_TIMEOUT,
  );

  it(
    'passes linear code that is several times slower per character on the larger input',
    () => {
      // What a processor cache does to a scan that fits it at one size and not at the other: the
      // CI failure this guards against was a single indexOf, 3.7 times slower per character at
      // four times the size.
      const cliff = (text: string) => {
        const passes = text.length > 20_000 ? 4 : 1;
        for (let pass = 0; pass < passes; pass += 1) linear(text);
      };
      const growth = measureGrowth(make, cliff, { start: 20_000, max: 320_000 });
      expect(growth.ok, growth.detail).toBe(true);
      expect(growth.ratio).toBeGreaterThan(40);
      expect(growth.detail).toMatch(/limit 101\.59$/);
    },
    GROWTH_TIMEOUT,
  );

  it(
    'fails code that grows as n^2 even with a large linear part at the smaller size',
    () => {
      // Half the time at the smaller size is a linear pass: (16 + 256) / 2 = 136.
      let base = 0;
      const mixed = (text: string) => {
        base ||= text.length;
        const extra = Math.round(text.length / base);
        for (let pass = 0; pass < extra; pass += 1) linear(text);
        linear(text);
      };
      const growth = measureGrowth(make, mixed, { start: 5_000, max: 80_000 });
      expect(growth.ok, growth.detail).toBe(false);
    },
    GROWTH_TIMEOUT,
  );

  it(
    'keeps the larger input within max and the smaller at least start',
    () => {
      const sizes: number[] = [];
      measureGrowth(
        (size) => {
          sizes.push(size);
          return make(size);
        },
        linear,
        { start: 100, max: 64_000 },
      );
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(100);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(64_000);
      const wide = measureGrowth(make, linear, { start: 500, max: 1_000 });
      expect(wide.detail).toMatch(/^size 500 took .* size 8000 took/);
    },
    GROWTH_TIMEOUT,
  );
});
