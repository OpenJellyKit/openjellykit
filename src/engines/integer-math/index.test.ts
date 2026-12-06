import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  digitCount,
  euclidSteps,
  exactSqrt,
  factorize,
  gcd,
  isPrime,
  isqrt,
  lcm,
  modPow,
  nextPrime,
  parseInteger,
  previousPrime,
  primality,
} from './index';
import { s } from './strings';

function errorOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('parseInteger', () => {
  it('reads signs, leading zeros and digit grouping', () => {
    expect(parseInteger('42')).toBe(42n);
    expect(parseInteger('  -0042 ')).toBe(-42n);
    expect(parseInteger('+7')).toBe(7n);
    expect(parseInteger('1 000 000')).toBe(1_000_000n);
    expect(parseInteger('12_345')).toBe(12_345n);
    expect(parseInteger('1 234 567')).toBe(1_234_567n);
    expect(parseInteger('-0')).toBe(0n);
  });

  it('keeps every digit of a very large number', () => {
    const big = '9'.repeat(1000);
    expect(parseInteger(big).toString()).toBe(big);
  });

  it('refuses empty and non-integer input with a message for the person', () => {
    expect(errorOf(() => parseInteger('   ')).message).toBe(s.empty);
    const decimal = errorOf(() => parseInteger('1.5'));
    expect(decimal.message).toBe(s.notAnInteger('1.5'));
    expect(decimal.detail).toBe(s.decimalDetail);
    expect(errorOf(() => parseInteger('12abc')).detail).toBe(s.notAnIntegerDetail);
    expect(errorOf(() => parseInteger('1 2-3')).message).toBe(s.notAnInteger('1 2-3'));
    // Only ASCII digits are digits here; other scripts are reported, not misread.
    expect(errorOf(() => parseInteger('١٢٣')).message).toBe(s.notAnInteger('١٢٣'));
    expect(errorOf(() => parseInteger('🙂')).message).toBe(s.notAnInteger('🙂'));
  });

  it('refuses more digits than allowed, ignoring leading zeros', () => {
    expect(errorOf(() => parseInteger('1'.repeat(1001))).message).toBe(s.tooManyDigits(1000));
    expect(parseInteger(`000${'1'.repeat(10)}`, 10)).toBe(1_111_111_111n);
    expect(errorOf(() => parseInteger('1'.repeat(11), 10)).message).toBe(s.tooManyDigits(10));
  });
});

describe('gcd, lcm and Euclid', () => {
  it('matches known answers', () => {
    expect(gcd(48n, 18n)).toBe(6n);
    expect(gcd(-48n, 18n)).toBe(6n);
    expect(gcd(0n, 5n)).toBe(5n);
    expect(gcd(0n, 0n)).toBe(0n);
    expect(lcm(4n, 6n)).toBe(12n);
    expect(lcm(-4n, 6n)).toBe(12n);
    expect(lcm(0n, 6n)).toBe(0n);
    expect(gcd(2n ** 200n * 3n, 2n ** 150n * 9n)).toBe(2n ** 150n * 3n);
  });

  it('records the division steps of Euclid', () => {
    expect(euclidSteps(462n, 1071n)).toEqual([
      { dividend: 1071n, divisor: 462n, quotient: 2n, remainder: 147n },
      { dividend: 462n, divisor: 147n, quotient: 3n, remainder: 21n },
      { dividend: 147n, divisor: 21n, quotient: 7n, remainder: 0n },
    ]);
    expect(euclidSteps(5n, 0n)).toEqual([]);
  });

  it('holds gcd · lcm = |a · b|', () => {
    for (const [a, b] of [
      [12n, 18n],
      [-35n, 64n],
      [10n ** 30n + 7n, 10n ** 20n + 3n],
    ] as const) {
      expect(gcd(a, b) * lcm(a, b)).toBe(a * b < 0n ? -a * b : a * b);
    }
  });
});

describe('modPow', () => {
  it('matches known answers', () => {
    expect(modPow(4n, 13n, 497n)).toBe(445n);
    expect(modPow(2n, 0n, 7n)).toBe(1n);
    expect(modPow(5n, 3n, 1n)).toBe(0n);
    expect(modPow(-2n, 3n, 5n)).toBe(2n);
  });
});

describe('primality', () => {
  it('classifies small numbers', () => {
    const primes = [2, 3, 5, 7, 11, 13, 97, 7919, 9973, 10007];
    for (const p of primes) expect(isPrime(BigInt(p))).toBe(true);
    for (const n of [-7, 0, 1, 4, 9, 561, 1105, 10001]) expect(isPrime(BigInt(n))).toBe(false);
  });

  it('agrees with a sieve below 50,000', () => {
    const composite = new Uint8Array(50_001);
    for (let i = 2; i * i <= 50_000; i++)
      if (!composite[i]) for (let j = i * i; j <= 50_000; j += i) composite[j] = 1;
    for (let n = 2; n <= 50_000; n++) expect(isPrime(BigInt(n))).toBe(!composite[n]);
  });

  it('catches strong pseudoprimes and Carmichael numbers', () => {
    // A strong pseudoprime to bases 2 through 23.
    expect(primality(3_825_123_056_546_413_051n)).toEqual({ prime: false, certain: true });
    expect(isPrime(41_041n)).toBe(false);
  });

  it('proves primes below 3.3 × 10^24 and marks larger ones probable', () => {
    expect(primality(2n ** 61n - 1n)).toEqual({ prime: true, certain: true });
    expect(primality(2n ** 127n - 1n)).toEqual({ prime: true, certain: false });
    expect(primality(2n ** 128n + 1n)).toEqual({ prime: false, certain: true });
  });
});

describe('factorize', () => {
  it('factors small numbers', () => {
    expect(factorize(360n)).toEqual({
      factors: [
        { prime: 2n, exponent: 3 },
        { prime: 3n, exponent: 2 },
        { prime: 5n, exponent: 1 },
      ],
      unfactored: [],
      certain: true,
    });
    expect(factorize(-97n).factors).toEqual([{ prime: 97n, exponent: 1 }]);
  });

  it('splits products of large primes with rho', () => {
    expect(factorize(1_000_003n * 1_000_033n).factors).toEqual([
      { prime: 1_000_003n, exponent: 1 },
      { prime: 1_000_033n, exponent: 1 },
    ]);
    // Cole, 1903: 2^67 − 1 = 193,707,721 × 761,838,257,287.
    expect(factorize(2n ** 67n - 1n).factors).toEqual([
      { prime: 193_707_721n, exponent: 1 },
      { prime: 761_838_257_287n, exponent: 1 },
    ]);
    expect(factorize(1_000_003n ** 3n).factors).toEqual([{ prime: 1_000_003n, exponent: 3 }]);
  });

  it('reports what it cannot split instead of guessing', () => {
    const hard = (2n ** 61n - 1n) * (2n ** 89n - 1n);
    const result = factorize(hard * 12n, 2_000);
    expect(result.factors).toEqual([
      { prime: 2n, exponent: 2 },
      { prime: 3n, exponent: 1 },
    ]);
    expect(result.unfactored).toEqual([hard]);
  });

  it('always rebuilds the number', () => {
    for (const n of [2n, 1024n, 999_999n, 600_851_475_143n, 2n ** 64n + 1n]) {
      const { factors, unfactored } = factorize(n);
      const product = factors.reduce((acc, f) => acc * f.prime ** BigInt(f.exponent), 1n);
      expect(unfactored.reduce((acc, u) => acc * u, product)).toBe(n);
    }
  });
});

describe('neighbouring primes', () => {
  it('finds the next and previous prime', () => {
    expect(nextPrime(-5n)).toBe(2n);
    expect(nextPrime(1n)).toBe(2n);
    expect(nextPrime(2n)).toBe(3n);
    expect(nextPrime(100n)).toBe(101n);
    expect(nextPrime(10n ** 18n)).toBe(10n ** 18n + 3n);
    expect(previousPrime(2n)).toBeNull();
    expect(previousPrime(3n)).toBe(2n);
    expect(previousPrime(100n)).toBe(97n);
    expect(previousPrime(10n ** 18n)).toBe(10n ** 18n - 11n);
  });
});

describe('digitCount', () => {
  it('counts digits of the absolute value', () => {
    expect(digitCount(0n)).toBe(1);
    expect(digitCount(-12345n)).toBe(5);
    expect(digitCount(10n ** 100n)).toBe(101);
  });
});

describe('isqrt and exactSqrt', () => {
  it('finds integer square roots', () => {
    for (let n = 0n; n < 2000n; n++) {
      const r = isqrt(n);
      expect(r * r <= n && (r + 1n) * (r + 1n) > n).toBe(true);
    }
    expect(isqrt(10n ** 100n)).toBe(10n ** 50n);
    expect(isqrt(10n ** 100n - 1n)).toBe(10n ** 50n - 1n);
    expect(() => isqrt(-1n)).toThrow(RangeError);
  });

  it('recognises perfect squares', () => {
    expect(exactSqrt(144n)).toBe(12n);
    expect(exactSqrt(0n)).toBe(0n);
    expect(exactSqrt(145n)).toBeNull();
    expect(exactSqrt(-4n)).toBeNull();
    expect(exactSqrt((2n ** 89n - 1n) ** 2n)).toBe(2n ** 89n - 1n);
  });
});
