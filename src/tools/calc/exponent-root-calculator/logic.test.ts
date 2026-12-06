import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { exponentReadout, power, root } from './logic';
import type { Inputs } from './options';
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

describe('power', () => {
  it('computes whole-number powers exactly', () => {
    expect(power(2, '10')).toMatchObject({ text: '1024', exact: true });
    expect(power(-3, '3')).toMatchObject({ text: '-27', exact: true });
    expect(power(1.1, '2')).toMatchObject({ text: '1.21', exact: true });
    expect(power(0.5, '-3')).toMatchObject({ text: '8', exact: true });
    expect(power(2, '-10')).toMatchObject({
      text: '0.0009765625',
      exact: true,
      fraction: '1/1024',
    });
    expect(power(3, '-1')).toMatchObject({
      text: '0.333333333333333',
      exact: false,
      fraction: '1/3',
    });
  });

  it('keeps every digit of a long power', () => {
    const result = power(2, '100');
    expect(result.full).toBe('1267650600228229401496703205376');
    expect(result.text).toBe('1.26765060022823 × 10³⁰');
  });

  it('handles fractional and decimal exponents', () => {
    expect(power(8, '1/3').text).toBe('2');
    expect(power(-8, '1/3').text).toBe('-2');
    expect(power(-8, '2/3').text).toBe('4');
    expect(power(27, '-2/3').text).toBe('0.111111111111111');
    expect(power(2, '0.5').text).toBe('1.4142135623731');
    expect(power(4, '1.5').text).toBe('8');
  });

  it('gives the principal complex value when there is no real one', () => {
    const result = power(-4, '1/2');
    expect(result.complex).toBe(true);
    expect(result.text).toBe('2i');
    expect(result.notes).toContain(s.noRealPower);
  });

  it('finds the complex angle exactly for a large fractional exponent', () => {
    expect(power(-1, '1000001/2').text).toBe('i');
    expect(power(-1, '200000000000000000001/2').text).toBe('i');
    expect(power(-1, '200000000000000000003/2').text).toBe('-i');
  });

  it('goes beyond the range of a double', () => {
    expect(power(10, '5000.5').text).toBe('3.16227766 × 10⁵⁰⁰⁰');
    expect(power(10, '-400.5').text).toBe('3.1622776602 × 10⁻⁴⁰¹');
    expect(power(2, '100000').full).toBeUndefined();
  });

  it('keeps 1 and -1 exact under an exponent too large for a double', () => {
    expect(power(1, '1e400')).toMatchObject({ text: '1', exact: true });
    expect(power(-1, '1e400')).toMatchObject({ text: '1', exact: true });
    expect(power(-1, '1e400/3')).toMatchObject({ text: '1', exact: true });
    expect(power(1, '-1e400')).toMatchObject({ text: '1', exact: true });
    expect(power(-1, '1000000000000000000000000000000000000001')).toMatchObject({
      text: '-1',
      exact: true,
    });
  });

  it('treats zero carefully', () => {
    expect(power(0, '0')).toMatchObject({ text: '1', notes: [s.zeroToZero] });
    expect(power(0, '5').text).toBe('0');
    expect(power(7, '0').text).toBe('1');
    expect(errorOf(() => power(0, '-1')).message).toBe(s.zeroNegative);
  });

  it('explains bad input', () => {
    expect(errorOf(() => power(Number.NaN, '2')).message).toBe(s.enterX);
    expect(errorOf(() => power(2, 'two')).message).toBe(
      s.exponentError('“two” is not a number or a fraction.'),
    );
    expect(errorOf(() => power(2, '')).message).toBe(
      s.exponentError('Enter a number or a fraction.'),
    );
    expect(errorOf(() => power(2, '1/0')).message).toBe(
      s.exponentError('A fraction cannot have zero as its denominator.'),
    );
  });
});

describe('root', () => {
  it('finds exact roots exactly', () => {
    expect(root(16, 2)).toMatchObject({ text: '4', exact: true });
    expect(root(27, 3)).toMatchObject({ text: '3', exact: true });
    expect(root(-27, 3)).toMatchObject({ text: '-3', exact: true });
    expect(root(81, 4)).toMatchObject({ text: '3', exact: true });
    expect(root(1024, 10)).toMatchObject({ text: '2', exact: true });
    expect(root(0, 5).text).toBe('0');
    expect(root(5, 1).text).toBe('5');
  });

  it('rounds irrational roots to 15 digits', () => {
    expect(root(2, 2)).toMatchObject({ text: '1.4142135623731', exact: false });
    expect(root(10, 3).text).toBe('2.15443469003188');
    expect(root(1e300, 7).text).toBe('7.19685673001152 × 10⁴²');
  });

  it('mentions the negative root of an even root', () => {
    expect(root(9, 2).notes).toContain(s.otherRoot('-3'));
  });

  it('gives a principal complex root for even roots of negatives', () => {
    expect(root(-4, 2)).toMatchObject({ text: '2i', complex: true });
    expect(root(-16, 4).text).toMatch(/^1\.414213562373\d* \+ 1\.414213562373\d*i$/);
  });

  it('refuses a bad root index', () => {
    for (const n of [0, -2, 2.5, 1001, Number.NaN]) {
      expect(errorOf(() => root(4, n)).message).toBe(s.badIndex);
    }
  });
});

describe('exponentReadout', () => {
  const base: Inputs = { mode: 'power', x: 2, exponent: '10', index: 4 };

  it('summarises each mode', () => {
    expect(exponentReadout(base).summary?.text).toBe('2^10 = 1024');
    expect(exponentReadout({ ...base, x: -8, exponent: '1/3' }).summary?.text).toBe(
      '(-8)^(1/3) = -2',
    );
    expect(exponentReadout({ ...base, mode: 'sqrt', x: 2 }).summary?.text).toBe(
      '√2 = 1.4142135623731',
    );
    expect(exponentReadout({ ...base, mode: 'cbrt', x: 27 }).summary?.text).toBe('∛27 = 3');
    expect(exponentReadout({ ...base, mode: 'nth', x: 81 }).summary?.text).toBe('⁴√81 = 3');
  });

  it('prints the full digits of a long result', () => {
    const readout = exponentReadout({ ...base, exponent: '200' });
    expect(readout.sections.some((section) => section.kind === 'code')).toBe(true);
  });
});
