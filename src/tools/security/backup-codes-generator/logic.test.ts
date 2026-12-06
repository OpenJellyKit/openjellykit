import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  alphabetOf,
  describeStrength,
  generateCode,
  groupCode,
  MAX_LENGTH,
  MIN_LENGTH,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const BASE: Options = { format: 'digits', length: 10, grouping: 'halves', separator: 'hyphen' };

/** A fake source that walks through the alphabet: 0, 1, 2… */
function counter() {
  let next = 0;
  return (max: number) => next++ % max;
}

describe('groupCode', () => {
  it('splits into halves, fours and fives with either separator', () => {
    expect(groupCode('0123456789', { grouping: 'halves', separator: 'hyphen' })).toBe(
      '01234-56789',
    );
    expect(groupCode('012345678', { grouping: 'halves', separator: 'space' })).toBe('01234 5678');
    expect(groupCode('0123456789', { grouping: 'fours', separator: 'hyphen' })).toBe(
      '0123-4567-89',
    );
    expect(groupCode('0123456789', { grouping: 'fives', separator: 'space' })).toBe('01234 56789');
    expect(groupCode('0123456789', { grouping: 'none', separator: 'space' })).toBe('0123456789');
  });
});

describe('generateCode', () => {
  it('draws from the chosen alphabet and groups the result', () => {
    expect(generateCode(BASE, new Set(), counter())).toBe('01234-56789');
    expect(
      generateCode({ ...BASE, format: 'hex', length: 8, grouping: 'fours' }, new Set(), counter()),
    ).toBe('0123-4567');
    expect(
      generateCode(
        { ...BASE, format: 'letters', length: 6, grouping: 'none' },
        new Set(),
        counter(),
      ),
    ).toBe('abcdef');
  });

  it('never uses characters that are easy to misread', () => {
    const letters = alphabetOf('letters');
    expect(letters).toHaveLength(31);
    for (const confusing of ['0', '1', 'i', 'l', 'o']) expect(letters).not.toContain(confusing);
  });

  it('uses only alphabet characters with real randomness, at every length', () => {
    for (const format of ['digits', 'letters', 'hex'] as const) {
      for (const length of [MIN_LENGTH, 12, MAX_LENGTH]) {
        const code = generateCode({ ...BASE, format, length, grouping: 'none' });
        expect(code).toHaveLength(length);
        expect([...code].every((c) => alphabetOf(format).includes(c))).toBe(true);
      }
    }
  });

  it('never repeats a code within a set', () => {
    const taken = new Set<string>();
    // A source that would give the same code twice, then a different one.
    const values = [...'000000', ...'000000', ...'111111'].map(Number);
    let index = 0;
    const replay = () => values[index++] ?? 0;
    const options: Options = { ...BASE, length: 6, grouping: 'none' };
    expect(generateCode(options, taken, replay)).toBe('000000');
    expect(generateCode(options, taken, replay)).toBe('111111');
    const many = new Set<string>();
    for (let n = 0; n < 100; n += 1) generateCode({ ...options, length: 6 }, many);
    expect(many.size).toBe(100);
  });

  it('spreads digits evenly', () => {
    const counts = new Array<number>(10).fill(0);
    for (let n = 0; n < 2000; n += 1) {
      for (const digit of generateCode({ ...BASE, length: 10, grouping: 'none' }))
        counts[Number(digit)]! += 1;
    }
    // 20,000 digits: each should be near 2,000.
    for (const count of counts) expect(Math.abs(count - 2000)).toBeLessThan(250);
  });

  it('refuses a length out of range', () => {
    for (const length of [MIN_LENGTH - 1, MAX_LENGTH + 1, 7.5, Number.NaN]) {
      expect(() => generateCode({ ...BASE, length })).toThrow(
        new ToolError(s.chooseLength(MIN_LENGTH, MAX_LENGTH)),
      );
    }
  });

  it('gives up on a broken random source instead of looping forever', () => {
    const taken = new Set(['000000']);
    expect(() => generateCode({ ...BASE, length: 6, grouping: 'none' }, taken, () => 0)).toThrow();
  });
});

describe('describeStrength', () => {
  it('states the entropy of one code', () => {
    expect(describeStrength({ format: 'digits', length: 10 })).toBe(s.strength('33'));
    expect(describeStrength({ format: 'hex', length: 16 })).toBe(s.strength('64'));
    expect(describeStrength({ format: 'letters', length: 10 })).toBe(s.strength('50'));
  });
});
