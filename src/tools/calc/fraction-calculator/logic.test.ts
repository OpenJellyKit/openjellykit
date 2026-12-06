import { describe, expect, it } from 'vitest';
import { rational } from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import { calculate, formatDecimal, formatMixed, fractionReadout } from './logic';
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

const answer = (a: string, op: 'add' | 'subtract' | 'multiply' | 'divide', b: string) =>
  calculate(a, op, b).result;

describe('calculate', () => {
  it('matches hand-worked answers for every operation', () => {
    expect(answer('1 1/2', 'add', '3/4')).toEqual(rational(9n, 4n));
    expect(answer('1/3', 'add', '1/6')).toEqual(rational(1n, 2n));
    expect(answer('1/2', 'subtract', '3/4')).toEqual(rational(-1n, 4n));
    expect(answer('2/3', 'multiply', '9/4')).toEqual(rational(3n, 2n));
    expect(answer('3/4', 'divide', '3/8')).toEqual(rational(2n));
    expect(answer('-2 1/2', 'divide', '-5/4')).toEqual(rational(2n));
    expect(answer('0.1', 'add', '0.2')).toEqual(rational(3n, 10n));
  });

  it('writes out the steps', () => {
    expect(calculate('1 1/2', 'add', '3/4').steps).toEqual([
      { label: s.stepRead, value: '3/2 + 3/4' },
      { label: s.stepCommon('4'), value: '6/4 + 3/4' },
      { label: s.stepCombineAdd, value: '(6 + 3)/4 = 9/4' },
      { label: s.stepAlreadySimplest, value: '9/4' },
      { label: s.stepMixed, value: '2 1/4' },
    ]);
    expect(calculate('3/4', 'divide', '-3/8').steps).toEqual([
      { label: s.stepRead, value: '3/4 ÷ −3/8' },
      { label: s.stepFlip, value: '3/4 × −8/3' },
      { label: s.stepMultiply, value: '(3 × (−8))/(4 × 3) = −24/12' },
      { label: s.stepSimplify('12'), value: '−2' },
    ]);
    expect(calculate('1/4', 'subtract', '3/4').steps[1]).toEqual({
      label: s.stepCombineSubtract,
      value: '(1 − 3)/4 = −2/4',
    });
  });

  it('keeps very large values exact', () => {
    const big = `1/${'9'.repeat(150)}`;
    const result = answer(big, 'multiply', `${'9'.repeat(150)}`);
    expect(result).toEqual(rational(1n));
  });

  it('names the box an error came from', () => {
    const first = errorOf(() => calculate('abc', 'add', '1'));
    expect(first.message).toBe(s.firstLabel('“abc” is not a number or a fraction.'));
    expect(first.detail).toBeTruthy();
    expect(errorOf(() => calculate('1', 'add', '')).message).toBe(
      s.secondLabel('Enter a number or a fraction.'),
    );
    expect(errorOf(() => calculate('1', 'add', '1/0')).message).toBe(
      s.secondLabel('A fraction cannot have zero as its denominator.'),
    );
    expect(errorOf(() => calculate('1', 'divide', '0')).message).toBe(
      'Division by zero is undefined.',
    );
    expect(errorOf(() => calculate('1', 'add', '😀/2')).message).toBe(
      s.secondLabel('“😀/2” is not a number or a fraction.'),
    );
  });
});

describe('formatting', () => {
  it('formats mixed numbers', () => {
    expect(formatMixed(rational(-9n, 4n))).toBe('−2 1/4');
    expect(formatMixed(rational(1n, 4n))).toBe('1/4');
    expect(formatMixed(rational(0n))).toBe('0');
    expect(formatMixed(rational(-6n))).toBe('−6');
  });

  it('formats decimals with the repeating block in brackets', () => {
    expect(formatDecimal(rational(1n, 6n)).text).toBe('0.1(6)');
    expect(formatDecimal(rational(-22n, 7n)).text).toBe('−3.(142857)');
    expect(formatDecimal(rational(9n, 4n)).text).toBe('2.25');
    expect(formatDecimal(rational(1n, 97n), 10).text).toBe('0.0103092783…');
  });
});

describe('fractionReadout', () => {
  it('shows the result three ways', () => {
    const readout = fractionReadout({ first: '1 1/2', operation: 'add', second: '3/4' });
    expect(readout.summary?.text).toBe('1 1/2 + 3/4 = 2 1/4');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '9/4',
      '2 1/4',
      '2.25',
    ]);
  });
});
