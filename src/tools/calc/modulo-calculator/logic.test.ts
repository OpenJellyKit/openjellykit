import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { divide, moduloReadout } from './logic';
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

const pair = (d: { quotient: bigint; remainder: bigint }) => [d.quotient, d.remainder];

describe('divide', () => {
  it('matches JavaScript, Python and Euclid for every sign combination', () => {
    // [a, n, truncated (JS), floored (Python), Euclidean]
    const cases: [bigint, bigint, bigint[], bigint[], bigint[]][] = [
      [17n, 5n, [3n, 2n], [3n, 2n], [3n, 2n]],
      [-17n, 5n, [-3n, -2n], [-4n, 3n], [-4n, 3n]],
      [17n, -5n, [-3n, 2n], [-4n, -3n], [-3n, 2n]],
      [-17n, -5n, [3n, -2n], [3n, -2n], [4n, 3n]],
      [15n, 5n, [3n, 0n], [3n, 0n], [3n, 0n]],
      [-15n, 5n, [-3n, 0n], [-3n, 0n], [-3n, 0n]],
      [0n, -7n, [0n, 0n], [0n, 0n], [0n, 0n]],
    ];
    for (const [a, n, truncated, floored, euclidean] of cases) {
      const result = divide(a, n);
      expect(pair(result.truncated)).toEqual(truncated);
      expect(pair(result.floored)).toEqual(floored);
      expect(pair(result.euclidean)).toEqual(euclidean);
      // The truncated pair is what JavaScript itself gives for small numbers.
      expect(Number(result.truncated.remainder)).toBe(Number(a) % Number(n) || 0);
    }
  });

  it('always satisfies a = q·n + r with the stated remainder ranges', () => {
    for (let a = -30n; a <= 30n; a++) {
      for (const n of [-7n, -3n, -1n, 1n, 2n, 9n]) {
        const result = divide(a, n);
        for (const d of Object.values(result)) expect(d.quotient * n + d.remainder).toBe(a);
        const size = n < 0n ? -n : n;
        expect(result.euclidean.remainder >= 0n && result.euclidean.remainder < size).toBe(true);
        if (result.floored.remainder !== 0n) {
          expect(result.floored.remainder < 0n).toBe(n < 0n);
        }
      }
    }
  });

  it('is exact for huge numbers', () => {
    const a = -(10n ** 500n) - 1n;
    const result = divide(a, 7n);
    expect(result.euclidean.quotient * 7n + result.euclidean.remainder).toBe(a);
    expect(result.euclidean.remainder).toBe(((a % 7n) + 7n) % 7n);
  });

  it('refuses a zero divisor', () => {
    expect(errorOf(() => divide(5n, 0n)).message).toBe(s.divideByZero);
  });
});

describe('moduloReadout', () => {
  it('summarises with the Euclidean result', () => {
    const readout = moduloReadout({ a: '-17', n: '5' });
    expect(readout.summary?.text).toBe('(-17) mod 5 = 3');
    const checks = readout.sections.find((section) => section.kind === 'rows');
    expect(checks?.kind === 'rows' && checks.rows.map((row) => row.value)).toEqual([
      '-17 = (-3) × 5 + (-2)',
      '-17 = (-4) × 5 + 3',
      '-17 = (-4) × 5 + 3',
    ]);
  });

  it('says when the conventions agree', () => {
    const notes = moduloReadout({ a: '17', n: '5' }).sections.filter((x) => x.kind === 'note');
    expect(notes[0]?.kind === 'note' && notes[0].text).toBe(s.allAgree);
    for (const [a, n] of [
      ['-10', '5'],
      ['10', '-5'],
      ['-10', '-5'],
    ] as const) {
      const exact = moduloReadout({ a, n }).sections.filter((x) => x.kind === 'note');
      expect(exact[0]?.kind === 'note' && exact[0].text).toBe(s.divisible);
    }
    const split = moduloReadout({ a: '-17', n: '5' }).sections.filter((x) => x.kind === 'note');
    expect(split[0]?.kind === 'note' && split[0].text).toBe(s.differ);
  });

  it('names the box an error came from', () => {
    expect(errorOf(() => moduloReadout({ a: '1.5', n: '2' })).message).toBe(
      s.dividendError('“1.5” is not a whole number.'),
    );
    expect(errorOf(() => moduloReadout({ a: '4', n: '' })).message).toBe(
      s.divisorError('Enter a whole number.'),
    );
    expect(errorOf(() => moduloReadout({ a: '4', n: '0' })).message).toBe(s.divideByZero);
    expect(errorOf(() => moduloReadout({ a: '٤', n: '2' })).message).toBe(
      s.dividendError('“٤” is not a whole number.'),
    );
  });
});
