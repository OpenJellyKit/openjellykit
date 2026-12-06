import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  buildPools,
  CHARACTER_SETS,
  entropyBits,
  generatedEntropyBits,
  generatePassword,
  secureRandomInt,
  strengthOf,
  type PasswordOptions,
} from './logic';
import meta from './meta';

const all: PasswordOptions = {
  length: 20,
  lowercase: true,
  uppercase: true,
  digits: true,
  symbols: true,
  excludeAmbiguous: false,
};

/**
 * Entropy straight from its definition, for pools small enough to list: walk
 * every way the generator can run (a character from each pool, the rest from
 * all of them, every shuffle), count how often each password comes out, and
 * sum −p × log2(p).
 */
function entropyByEnumeration(poolSizes: readonly number[], length: number): number {
  const pools = poolSizes.map((size, pool) =>
    Array.from({ length: size }, (_, index) => `${pool}.${index}`),
  );
  const everything = pools.flat();
  const timesMade = new Map<string, number>();
  let runs = 0;

  const shuffle = (left: string[], password: string[]) => {
    if (left.length === 0) {
      const key = password.join(' ');
      timesMade.set(key, (timesMade.get(key) ?? 0) + 1);
      runs += 1;
      return;
    }
    left.forEach((char, index) => {
      shuffle(
        left.filter((_, other) => other !== index),
        [...password, char],
      );
    });
  };
  const draw = (chars: string[]) => {
    if (chars.length === length) shuffle(chars, []);
    else for (const char of pools[chars.length] ?? everything) draw([...chars, char]);
  };
  draw([]);

  let bits = 0;
  for (const times of timesMade.values()) bits -= (times / runs) * Math.log2(times / runs);
  return bits;
}

/**
 * The same entropy for pools too large to list, summed over every mix of
 * types (how many characters of each a password has). All passwords of one
 * mix are equally likely, so each mix adds (how many there are) × p × −log2(p).
 * Worked in logarithms, because both factors are far outside a double's range.
 */
function entropyByMix(
  poolSizes: readonly number[],
  length: number,
): { bits: number; probability: number } {
  const types = poolSizes.length;
  const everything = poolSizes.reduce((sum, size) => sum + size, 0);
  const logFactorial = [0];
  for (let n = 1; n <= length; n += 1) logFactorial.push((logFactorial[n - 1] ?? 0) + Math.log(n));
  const lf = (n: number) => logFactorial[n] ?? Number.NaN;

  let bits = 0;
  let probability = 0;
  const visit = (counts: number[], left: number) => {
    if (counts.length < types - 1) {
      // Leave at least one character for each type still to come.
      for (let count = 1; count <= left - (types - 1 - counts.length); count += 1) {
        visit([...counts, count], left - count);
      }
      return;
    }
    const mix = [...counts, left];
    let logEach = lf(length - types) - lf(length) - (length - types) * Math.log(everything);
    let logHowMany = lf(length);
    mix.forEach((count, type) => {
      const size = poolSizes[type] ?? Number.NaN;
      logEach += Math.log(count / size);
      logHowMany += count * Math.log(size) - lf(count);
    });
    const share = Math.exp(logHowMany + logEach);
    probability += share;
    bits += share * (-logEach / Math.LN2);
  };
  visit([], length);
  return { bits, probability };
}

describe('generatePassword', () => {
  it('produces the requested length for the whole allowed range', () => {
    for (const length of [4, 5, 16, 64, 128]) {
      expect(generatePassword({ ...all, length })).toHaveLength(length);
    }
  });

  it('includes at least one character of every selected type', () => {
    for (let round = 0; round < 300; round += 1) {
      const password = generatePassword({ ...all, length: 4 });
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[0-9]/);
      expect(password).toMatch(/[^a-zA-Z0-9]/);
    }
  });

  it('only uses characters from the selected types', () => {
    const digitsOnly = generatePassword({
      ...all,
      lowercase: false,
      uppercase: false,
      symbols: false,
      length: 64,
    });
    expect(digitsOnly).toMatch(/^[0-9]{64}$/);
    const letters = generatePassword({ ...all, digits: false, symbols: false, length: 64 });
    expect(letters).toMatch(/^[a-zA-Z]{64}$/);
  });

  it('never emits look-alike characters when they are excluded', () => {
    for (let round = 0; round < 100; round += 1) {
      expect(generatePassword({ ...all, length: 64, excludeAmbiguous: true })).not.toMatch(
        /[Il1O0o]/,
      );
    }
  });

  it('does not repeat itself', () => {
    const seen = new Set(Array.from({ length: 500 }, () => generatePassword(all)));
    expect(seen.size).toBe(500);
  });

  it('is fully determined by the random source', () => {
    const zero = () => 0;
    expect(generatePassword({ ...all, length: 6 }, zero)).toBe('A0!aaa');
  });

  it('spreads characters roughly evenly across the pool', () => {
    const counts = new Map<string, number>();
    const sample = generatePassword({
      ...all,
      lowercase: false,
      uppercase: false,
      symbols: false,
      length: 128,
    }).concat(
      ...Array.from({ length: 80 }, () =>
        generatePassword({
          ...all,
          lowercase: false,
          uppercase: false,
          symbols: false,
          length: 128,
        }),
      ),
    );
    for (const char of sample) counts.set(char, (counts.get(char) ?? 0) + 1);
    expect(counts.size).toBe(10);
    const expected = sample.length / 10;
    for (const count of counts.values())
      expect(Math.abs(count - expected) / expected).toBeLessThan(0.2);
  });

  it('rejects impossible settings', () => {
    expect(() =>
      generatePassword({
        ...all,
        lowercase: false,
        uppercase: false,
        digits: false,
        symbols: false,
      }),
    ).toThrow(/at least one type/);
    expect(() => generatePassword({ ...all, length: 3 })).toThrow(ToolError);
    expect(() => generatePassword({ ...all, length: 129 })).toThrow(ToolError);
    expect(() => generatePassword({ ...all, length: Number.NaN })).toThrow(ToolError);
  });
});

describe('secureRandomInt', () => {
  it('stays in range and covers it', () => {
    const seen = new Set<number>();
    for (let round = 0; round < 2000; round += 1) {
      const value = secureRandomInt(7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
      seen.add(value);
    }
    expect(seen.size).toBe(7);
    expect(secureRandomInt(1)).toBe(0);
  });

  it('rejects invalid bounds', () => {
    expect(() => secureRandomInt(0)).toThrow(RangeError);
    expect(() => secureRandomInt(1.5)).toThrow(RangeError);
  });
});

describe('pools and strength', () => {
  it('builds one pool per selected type', () => {
    expect(buildPools(all)).toEqual(Object.values(CHARACTER_SETS));
    expect(buildPools({ ...all, symbols: false, excludeAmbiguous: true })).toEqual([
      'abcdefghijkmnpqrstuvwxyz',
      'ABCDEFGHJKLMNPQRSTUVWXYZ',
      '23456789',
    ]);
  });

  it('names in the FAQ every look-alike that the option leaves out', () => {
    const kept = buildPools({ ...all, excludeAmbiguous: true }).join('');
    const leftOut = [...Object.values(CHARACTER_SETS).join('')].filter(
      (char) => !kept.includes(char),
    );
    expect(leftOut.join('')).toBe('loIO01');

    const answer = meta.faq.find((item) => item.q === 'What are ambiguous characters?')?.a;
    const nameOf = (char: string) => {
      if (/[0-9]/.test(char)) return `the digit ${char}`;
      return char === char.toUpperCase() ? `capital ${char}` : `lowercase ${char}`;
    };
    for (const char of leftOut) expect(answer, nameOf(char)).toContain(nameOf(char));
  });

  it('calculates entropy from pool size and length when there is one type', () => {
    expect(
      entropyBits({ ...all, lowercase: false, uppercase: false, symbols: false, length: 6 }),
    ).toBeCloseTo(6 * Math.log2(10), 10);
    expect(
      entropyBits({ ...all, uppercase: false, digits: false, symbols: false, length: 128 }),
    ).toBeCloseTo(128 * Math.log2(26), 9);
    expect(
      entropyBits({ ...all, lowercase: false, uppercase: false, digits: false, symbols: false }),
    ).toBe(0);
  });

  it('does not count passwords the guaranteed characters rule out', () => {
    // Four characters with one of each type: 4! orders of 26 × 26 × 10 × 24 choices, all equally likely.
    const shortest = entropyBits({ ...all, length: 4 });
    expect(shortest).toBeCloseTo(Math.log2(24 * 26 * 26 * 10 * 24), 10);
    expect(shortest).toBeCloseTo(21.89, 2);
    // Not the 4 × log2(86) = 25.7 bits of four characters drawn freely from all 86.
    expect(4 * Math.log2(86) - shortest).toBeGreaterThan(3.8);
  });

  it('matches the entropy of every way the generator can run, counted one by one', () => {
    for (const [poolSizes, length] of [
      [[2, 1], 3],
      [[2, 3], 4],
      [[1, 2, 3], 5],
      [[2, 2, 1, 1], 4],
      [[2, 2, 1, 1], 6],
      [[3], 4],
    ] as const) {
      expect(generatedEntropyBits(poolSizes, length), `${poolSizes} at ${length}`).toBeCloseTo(
        entropyByEnumeration(poolSizes, length),
        9,
      );
    }
  });

  it('matches the entropy summed over every mix of types, for the real character sets', () => {
    const settings: PasswordOptions[] = [
      ...[4, 5, 8, 10, 20, 64, 128].map((length) => ({ ...all, length })),
      { ...all, length: 16, excludeAmbiguous: true },
      { ...all, length: 12, uppercase: false, symbols: false },
      { ...all, length: 9, digits: false },
    ];
    for (const options of settings) {
      const sizes = buildPools(options).map((pool) => pool.length);
      const expected = entropyByMix(sizes, options.length);
      // The probabilities of all passwords add up to one, so none was missed or counted twice.
      expect(expected.probability, JSON.stringify(options)).toBeCloseTo(1, 9);
      expect(entropyBits(options), JSON.stringify(options)).toBeCloseTo(expected.bits, 8);
    }
  });

  it('reports known values for all four types', () => {
    expect(entropyBits({ ...all, length: 8 })).toBeCloseTo(50.336728, 5);
    expect(entropyBits({ ...all, length: 10 })).toBeCloseTo(63.5395, 5);
    expect(entropyBits(all)).toBeCloseTo(128.306675, 5);
    expect(entropyBits({ ...all, length: 128 })).toBeCloseTo(822.544249, 5);
  });

  it('stays below the freely drawn figure by an amount that shrinks with length', () => {
    let previousGap = Infinity;
    for (const length of [4, 6, 10, 20, 40, 128]) {
      const gap = length * Math.log2(86) - entropyBits({ ...all, length });
      expect(gap, `length ${length}`).toBeGreaterThan(0);
      expect(gap, `length ${length}`).toBeLessThan(previousGap);
      previousGap = gap;
    }
    expect(previousGap).toBeLessThan(0.02);
  });

  it('does not grade a ten-character password of all types as strong', () => {
    // 10 × log2(86) is 64.3 bits, just over the line; what is generated has 63.5.
    expect(strengthOf(entropyBits({ ...all, length: 10 })).label).toBe('Fair');
    expect(strengthOf(entropyBits({ ...all, length: 11 })).label).toBe('Strong');
  });

  it('grades strength by entropy', () => {
    expect(strengthOf(20).label).toBe('Weak');
    expect(strengthOf(40).label).toBe('Fair');
    expect(strengthOf(64).label).toBe('Strong');
    expect(strengthOf(128)).toEqual({ label: 'Very strong', tone: 'ok', level: 4 });
  });
});
