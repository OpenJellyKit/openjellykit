import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { brief, gcdLcm, gcdLcmReadout, MAX_STEPS, parseList } from './logic';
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

describe('parseList', () => {
  it('splits on commas, semicolons, spaces and new lines', () => {
    expect(parseList('12, 18;30\n\t42  -6')).toEqual([12n, 18n, 30n, 42n, -6n]);
    expect(parseList('1_000 2_000')).toEqual([1000n, 2000n]);
  });

  it('says which entry is wrong', () => {
    const bad = errorOf(() => parseList('12, 1.5, 3'));
    expect(bad.message).toBe(s.inEntry(2, '“1.5” is not a whole number.'));
    expect(bad.detail).toBeTruthy();
    expect(errorOf(() => parseList('4, ٣')).message).toBe(
      s.inEntry(2, '“٣” is not a whole number.'),
    );
    expect(errorOf(() => parseList('')).message).toBe(s.needTwo);
    expect(errorOf(() => parseList('  7  ')).message).toBe(s.needTwo);
    expect(errorOf(() => parseList(Array(101).fill('2').join(','))).message).toBe(s.tooMany(100));
    expect(errorOf(() => parseList(`1, ${'9'.repeat(301)}`)).message).toBe(
      s.inEntry(2, 'Numbers are limited to 300 digits here.'),
    );
  });
});

describe('gcdLcm', () => {
  it('matches known answers', () => {
    expect(gcdLcm([12n, 18n])).toMatchObject({ gcd: 6n, lcm: 36n });
    expect(gcdLcm([1071n, 462n])).toMatchObject({ gcd: 21n, lcm: 23562n });
    expect(gcdLcm([12n, 18n, 30n])).toMatchObject({ gcd: 6n, lcm: 180n });
    expect(gcdLcm([-4n, 6n])).toMatchObject({ gcd: 2n, lcm: 12n });
    expect(gcdLcm([0n, 9n])).toMatchObject({ gcd: 9n, lcm: 0n });
    expect(gcdLcm([0n, 0n])).toMatchObject({ gcd: 0n, lcm: 0n });
    expect(gcdLcm([7n, 13n])).toMatchObject({ gcd: 1n, lcm: 91n });
  });

  it('computes the LCM of 1 to 20', () => {
    const numbers = Array.from({ length: 20 }, (_, i) => BigInt(i + 1));
    expect(gcdLcm(numbers).lcm).toBe(232_792_560n);
  });

  it('handles very large numbers exactly', () => {
    const p = 2n ** 127n - 1n;
    const result = gcdLcm([p * 6n, p * 10n]);
    expect(result.gcd).toBe(p * 2n);
    expect(result.lcm).toBe(p * 30n);
  });
});

describe('brief', () => {
  it('groups short numbers and abbreviates long ones', () => {
    expect(brief(1234567n)).toBe('1,234,567');
    expect(brief(10n ** 40n + 7n)).toBe('10000000…00000007');
  });
});

describe('gcdLcmReadout', () => {
  it('lists Euclid’s steps for each pair', () => {
    const readout = gcdLcmReadout({ numbers: '1071, 462' });
    expect(readout.summary?.text).toBe(s.summary('21', '23,562'));
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.map((row) => row[1])).toEqual([
      '1,071 = 2 × 462 + 147',
      '462 = 3 × 147 + 21',
      '147 = 7 × 21 + 0',
    ]);
    const working = readout.sections.find((section) => section.kind === 'rows');
    expect(working?.kind === 'rows' && working.rows[0]?.value).toBe('1,071 × 462 ÷ 21 = 23,562');
  });

  it('notes coprime, zero and negative inputs', () => {
    const notes = (text: string) =>
      gcdLcmReadout({ numbers: text })
        .sections.filter((section) => section.kind === 'note')
        .map((section) => (section.kind === 'note' ? section.text : ''));
    expect(notes('8, 15')).toContain(s.coprime);
    expect(notes('0, 5')).toContain(s.someZero);
    expect(notes('0, 0')).toContain(s.allZero);
    expect(notes('-8, 12')).toContain(s.negatives);
  });

  it('caps the steps table on huge input and prints long results in full', () => {
    const fib = [1n, 1n];
    while (fib.length < 900) fib.push((fib.at(-1) ?? 0n) + (fib.at(-2) ?? 0n));
    // Consecutive Fibonacci numbers are Euclid’s worst case: one step per term.
    const a = fib[898] ?? 0n;
    const b = fib[897] ?? 0n;
    const readout = gcdLcmReadout({ numbers: `${a}, ${b}` });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBe(MAX_STEPS);
    expect(readout.sections.some((section) => section.kind === 'code')).toBe(true);
  });
});
