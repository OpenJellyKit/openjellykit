import { describe, expect, it } from 'vitest';
import { factorize } from '@/engines/integer-math';
import { ToolError } from '@/lib/errors';
import { checkPrime, divisorCount, formatFactorization, primeReadout } from './logic';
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

describe('checkPrime', () => {
  it('classifies known numbers', () => {
    expect(checkPrime('2147483647')).toMatchObject({
      kind: 'prime',
      certain: true,
      next: 2_147_483_659n,
      previous: 2_147_483_629n,
    });
    expect(checkPrime('561').kind).toBe('composite');
    expect(checkPrime('1')).toMatchObject({ kind: 'neither', next: 2n, previous: null });
    expect(checkPrime('0').kind).toBe('neither');
    expect(checkPrime('-7')).toMatchObject({ kind: 'neither', next: 2n, previous: null });
    expect(checkPrime('2')).toMatchObject({ kind: 'prime', next: 3n, previous: null });
  });

  it('marks a prime above 3.3 × 10^24 as probable', () => {
    expect(checkPrime((2n ** 127n - 1n).toString())).toMatchObject({
      kind: 'prime',
      certain: false,
    });
  });

  it('accepts digit grouping and 100 digits, refuses more', () => {
    expect(checkPrime('1 000 003').kind).toBe('prime');
    expect(checkPrime(`1${'0'.repeat(99)}`).kind).toBe('composite');
    expect(errorOf(() => checkPrime(`1${'0'.repeat(100)}`)).message).toBe(
      'Numbers are limited to 100 digits here.',
    );
    expect(errorOf(() => checkPrime('')).message).toBe('Enter a whole number.');
    expect(errorOf(() => checkPrime('7.0')).message).toBe('“7.0” is not a whole number.');
  });
});

describe('formatting', () => {
  it('writes factorizations with superscript exponents', () => {
    expect(formatFactorization(factorize(360n))).toBe('2³ × 3² × 5');
    expect(formatFactorization(factorize(2n ** 12n))).toBe('2¹²');
    expect(
      formatFactorization({
        factors: [{ prime: 3n, exponent: 1 }],
        unfactored: [91n],
        certain: true,
      }),
    ).toBe('3 × (91)');
  });

  it('counts divisors', () => {
    expect(divisorCount(factorize(360n))).toBe(24n);
    expect(divisorCount(factorize(97n))).toBe(2n);
  });
});

describe('primeReadout', () => {
  it('reports a composite with its factors', () => {
    const readout = primeReadout({ number: '600851475143' });
    expect(readout.summary?.text).toBe(s.isComposite('600851475143'));
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.slice(0, 3).map((row) => row.value)).toEqual([
      '71 × 839 × 1471 × 6857',
      '71',
      '16',
    ]);
  });

  it('warns when a part cannot be split and notes probable primes', () => {
    const hard = (2n ** 89n - 1n) * (2n ** 107n - 1n);
    const readout = primeReadout({ number: hard.toString() });
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes.map((note) => note.kind === 'note' && note.text)).toContain(s.partial(1));
  });

  it('explains 0, 1 and negatives', () => {
    const readout = primeReadout({ number: '1' });
    expect(readout.summary?.text).toBe(s.isNeither('1'));
    expect(
      readout.sections.some((section) => section.kind === 'note' && section.text === s.belowTwo),
    ).toBe(true);
  });
});
